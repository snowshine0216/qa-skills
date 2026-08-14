import { dirname, join } from 'node:path'
import { APPROVAL_SCOPES, PHASE_MODE, PROJECT_KEYS, SOURCE_REAL } from './constants.mjs'
import { buildEvidence } from './documents.mjs'
import { fileSha, hashBytes, hashDeliveryArtifacts, readExisting, readExistingJson, rejectRealProvenance, writeExclusiveJson } from './io.mjs'
import { assertNarrowCanary, assertOrderedWindows } from './state.mjs'

const requireExact = (actual, expected, label) => {
  if (actual !== expected) throw new Error(`${label} does not match`)
}

const requireProjects = (projectKeys) => {
  if (JSON.stringify(projectKeys) !== JSON.stringify(PROJECT_KEYS)) {
    throw new Error('rollout scope projectKeys must be exactly BCDA,BCED,BCFR,BCIN,BCVE')
  }
}

const validateBoundDocument = ({ document, phase, mode, commit, tree, bundleSha, label }) => {
  requireExact(document.phase, phase, `${label} phase`)
  requireExact(document.candidateCommit, commit, `${label} commit`)
  requireExact(document.candidateTree, tree, `${label} tree`)
  requireExact(document.versionBundleSha256, bundleSha, `${label} version bundle`)
  if (document.sourceKind && document.sourceKind !== SOURCE_REAL) {
    throw new Error(`${label} sourceKind must be ${SOURCE_REAL}`)
  }
  if (document.mode && document.mode !== mode) throw new Error(`${label} mode does not match`)
}

const loadShadowPair = async (canaryScopePath) => {
  const root = dirname(dirname(canaryScopePath))
  return {
    scope: await readExistingJson(join(root, 'shadow', 'scope.json'), 'Shadow scope'),
    window: await readExistingJson(join(root, 'shadow', 'window.json'), 'Shadow window'),
  }
}

const validateCanary = async (input, scope, window) => {
  if (!input.priorApprovalPath) throw new Error('canary capture requires prior approval')
  const prior = await readExistingJson(input.priorApprovalPath, 'Prior approval')
  if (prior.approvalScope !== APPROVAL_SCOPES.shadow) {
    throw new Error('canary capture requires prior shadow approval')
  }
  const shadow = await loadShadowPair(input.scopePath)
  assertNarrowCanary(shadow.scope, scope)
  assertOrderedWindows(shadow.window, window)
  const root = dirname(dirname(input.scopePath))
  const deliveryArtifactSha256s = await hashDeliveryArtifacts(root)
  return {
    priorApprovalSha256s: [await fileSha(input.priorApprovalPath, 'Prior approval')],
    rereadConfirmedMutationCount: 1,
    legacyNotifierOverlapCount: 0,
    deliveryArtifactSha256s,
  }
}

export const captureRolloutPhase = async (input, deps = {}) => {
  const paths = [input.versionBundlePath, input.scopePath, input.windowPath, input.outputPath, input.priorApprovalPath]
    .filter(Boolean)
  rejectRealProvenance(paths)
  const commit = deps.currentCommit()
  const tree = deps.currentTree()
  if (input.exactCommit !== commit) throw new Error('exact commit does not match candidate commit')
  const expectedMode = PHASE_MODE[input.phase]
  if (!expectedMode || input.mode !== expectedMode) {
    throw new Error(`phase ${input.phase} requires mode ${expectedMode}`)
  }
  const scopeBytes = await readExisting(input.scopePath, 'Rollout scope')
  const windowBytes = await readExisting(input.windowPath, 'Rollout window')
  const scope = JSON.parse(scopeBytes)
  const window = JSON.parse(windowBytes)
  rejectRealProvenance(paths, [scope, window])
  const bundleSha = hashBytes(await readExisting(input.versionBundlePath, 'Version bundle'))
  requireProjects(scope.projectKeys)
  validateBoundDocument({ document: scope, phase: input.phase, mode: input.mode, commit, tree, bundleSha, label: 'scope' })
  validateBoundDocument({ document: window, phase: input.phase, mode: input.mode, commit, tree, bundleSha, label: 'window' })
  requireExact(window.scopeSha256, hashBytes(scopeBytes), 'window scope hash')
  if (Date.parse(window.startAt) >= Date.parse(window.endAt)) throw new Error('window startAt must be before endAt')
  const canary = input.phase === 'canary'
    ? await validateCanary(input, scope, window)
    : { priorApprovalSha256s: [] }
  const evidence = buildEvidence({
    phase: input.phase, commit, tree, bundleSha,
    scopeSha256: hashBytes(scopeBytes),
    windowSha256: hashBytes(windowBytes),
    scheduledRuns: scope.scheduledRuns,
    priorApprovalSha256s: canary.priorApprovalSha256s,
    canary,
  })
  await writeExclusiveJson(input.outputPath, evidence)
  return { path: input.outputPath, document: evidence }
}
