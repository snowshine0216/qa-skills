import {
  closeSync,
  openSync,
  readSync,
  realpathSync,
  statSync,
} from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { isEvidenceLocator } from '../causation/evidence-values.mjs'

function evidenceGroups(value, trail = []) {
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([field, child]) => {
    const path = [...trail, field]
    if (field === 'failureLayerEvidence' && child && typeof child === 'object' && !Array.isArray(child)) {
      return evidenceGroups(child, path)
    }
    return /evidence$/i.test(field)
      ? [{ field, path, entries: child }]
      : evidenceGroups(child, path)
  })
}

function isRemoteLocator(locator) {
  return /^https?:\/\//i.test(locator.trim())
}

function localArtifactPath(locator) {
  return locator.trim().replace(/#.*$/, '').replace(/:\d+(?:-\d+)?$/, '')
}

function isContained(root, target) {
  const pathFromRoot = relative(root, target)
  return pathFromRoot.length > 0
    && !pathFromRoot.startsWith(`..${sep}`)
    && pathFromRoot !== '..'
    && !isAbsolute(pathFromRoot)
}

function isCausationProofField({ field, path }) {
  return field === 'counterfactualEvidence' || path.includes('discriminatingTests')
}

function artifactIdentity(stats) {
  return `${stats.dev}:${stats.ino}`
}

function resolveLocalArtifact(runRoot, locator) {
  const artifactPath = localArtifactPath(locator)
  if (isAbsolute(artifactPath)) throw new Error(`evidence locator escapes the run root: ${locator}`)
  const resolved = resolve(runRoot, artifactPath)
  if (!isContained(runRoot, resolved)) {
    throw new Error(`evidence locator escapes the run root: ${locator}`)
  }
  try {
    return realpathSync(resolved)
  } catch {
    throw new Error(`missing evidence artifact: ${locator}`)
  }
}

function assertReadableEvidence(realArtifact, locator) {
  const descriptor = openSync(realArtifact, 'r')
  try {
    const probe = Buffer.alloc(1)
    if (readSync(descriptor, probe, 0, 1, 0) !== 1) {
      throw new Error(`evidence artifact is unreadable: ${locator}`)
    }
  } finally {
    closeSync(descriptor)
  }
}

function assertAllowedIdentity({ field, identity, path, protectedIdentities }) {
  if (identity === protectedIdentities.causation && isCausationProofField({ field, path })) {
    throw new Error('discriminating and counterfactual evidence cannot be the causation ledger')
  }
  if (identity === protectedIdentities.findings || identity === protectedIdentities.causation) {
    throw new Error('evidence cannot reference findings or causation artifacts')
  }
}

function inspectLocalArtifact({ field, locator, path, protectedIdentities, runRoot }) {
  if (!isEvidenceLocator(locator) || isRemoteLocator(locator)) {
    throw new Error(`invalid local evidence locator: ${locator}`)
  }
  const realArtifact = resolveLocalArtifact(runRoot, locator)
  const realRoot = realpathSync(runRoot)
  if (!isContained(realRoot, realArtifact)) {
    throw new Error(`evidence symlink escapes the run root: ${locator}`)
  }
  const stats = statSync(realArtifact)
  if (!stats.isFile()) throw new Error(`evidence artifact is not a file: ${locator}`)
  const identity = artifactIdentity(stats)
  assertAllowedIdentity({ field, identity, path, protectedIdentities })
  if (stats.size === 0) throw new Error(`evidence artifact is empty: ${locator}`)
  assertReadableEvidence(realArtifact, locator)
  return identity
}

function evidenceIdentities(entries, identityByLocator) {
  return new Set((entries ?? [])
    .filter((locator) => !isRemoteLocator(locator))
    .map((locator) => identityByLocator.get(locator))
    .filter(Boolean))
}

function evidenceSetsOverlap(first, second, identityByLocator) {
  const firstIdentities = evidenceIdentities(first, identityByLocator)
  return [...evidenceIdentities(second, identityByLocator)]
    .some((identity) => firstIdentities.has(identity))
}

function assertDistinctRegressionEvidence(ledger, identities) {
  if (ledger.changeStatus !== 'proven-regression') return
  if (evidenceSetsOverlap(
    ledger.equivalenceMatrix?.good?.evidence,
    ledger.equivalenceMatrix?.bad?.evidence,
    identities,
  )) throw new Error('good and bad evidence must be physically distinct')
}

function hypothesisEvidence(ledger, status) {
  return (ledger.hypotheses ?? [])
    .filter((hypothesis) => hypothesis.status === status)
    .flatMap((hypothesis) => hypothesis.evidence)
}

function assertDistinctHypothesisEvidence(ledger, identities) {
  if (ledger.causalStatus !== 'established') return
  if (evidenceSetsOverlap(
    hypothesisEvidence(ledger, 'supported'),
    hypothesisEvidence(ledger, 'falsified'),
    identities,
  )) throw new Error('supported and falsified evidence must be physically distinct')
}

function inspectEvidenceGroup(group, context) {
  const { entries, field } = group
  if (!Array.isArray(entries) || entries.some((entry) => !isEvidenceLocator(entry))) {
    throw new Error(`malformed evidence entries in ${field}`)
  }
  const remote = entries.filter(isRemoteLocator)
  const local = entries.filter((locator) => !isRemoteLocator(locator))
  if (remote.length > 0 && local.length === 0) {
    throw new Error(`remote evidence URL requires a captured local artifact in ${field}`)
  }
  return local.map((locator) => [locator, inspectLocalArtifact({ ...group, ...context, locator })])
}

export function assertEvidenceArtifacts({ causationPath, findingsPath, ledger, runRoot }) {
  const protectedIdentities = {
    causation: artifactIdentity(statSync(realpathSync(causationPath))),
    findings: artifactIdentity(statSync(realpathSync(findingsPath))),
  }
  const context = { protectedIdentities, runRoot }
  const identities = new Map(evidenceGroups(ledger)
    .flatMap((group) => inspectEvidenceGroup(group, context)))
  assertDistinctRegressionEvidence(ledger, identities)
  assertDistinctHypothesisEvidence(ledger, identities)
}
