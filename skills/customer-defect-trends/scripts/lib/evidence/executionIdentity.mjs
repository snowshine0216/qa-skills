import { canonicalJson } from '../classification/digest.mjs'
import { sha256Hex } from './identity.mjs'

export const EXECUTION_SCHEMA = 'customer-defect-trends-execution/v2'

export function listed(value) {
  return Array.isArray(value) ? value : []
}

export function originalAttemptId(attempt) {
  const id = attempt?.id ?? attempt?.attemptId ?? null
  return typeof id === 'string' && id.length > 0 ? id : null
}

export function attemptOrdinal(attempt) {
  if (Number.isInteger(attempt?.attempt)) return attempt.attempt
  if (Number.isInteger(attempt?.attemptOrdinal)) return attempt.attempt
  return null
}

export function isDerivedDisposition(attempt) {
  return attemptOrdinal(attempt) === 0
}

export function copyProductIdentity(value) {
  if (!value || typeof value !== 'object') return null
  const source = value.env_build_identity ?? value
  const identity = {
    component: source.component ?? null,
    version: source.version ?? null,
    digest: source.digest ?? null,
    sourceRevision: source.sourceRevision ?? null,
  }
  if (Object.values(identity).every((field) => field == null)) return null
  return identity
}

export function productArtifactOf(attempt, history = {}) {
  return copyProductIdentity(
    attempt?.artifact
    ?? attempt?.productArtifact
    ?? history?.run?.productArtifact
    ?? history?.task?.productArtifact
    ?? history?.manifest?.env_build_identity
    ?? null,
  )
}

export function toolProvenance(run = {}) {
  return {
    gitSha: run?.git_sha ?? run?.gitSha ?? null,
    versionAtStart: run?.version_at_start ?? run?.versionAtStart ?? null,
  }
}

export function checkIdsOf(attempt) {
  const fromResults = listed(attempt?.check_results).map((row) => row.check_id ?? row.checkId).filter(Boolean)
  const explicit = attempt?.checkId ?? attempt?.check_id ?? null
  return [...new Set([
    ...listed(attempt?.checkIds),
    ...listed(attempt?.check_ids),
    ...(explicit ? [explicit] : []),
    ...fromResults,
  ])]
}

export function attemptTuple(attempt, sourceIdentity = {}) {
  return {
    sourceRoot: sourceIdentity.sourceRoot ?? attempt.sourceRoot ?? null,
    runFolderId: sourceIdentity.runFolderId ?? attempt.runFolderId ?? null,
    unitId: attempt.unitId ?? attempt.unit_id ?? attempt.scenarioId ?? null,
    checkId: attempt.checkId ?? checkIdsOf(attempt)[0] ?? null,
    attemptOrdinal: attemptOrdinal(attempt),
    originalId: originalAttemptId(attempt),
  }
}

export function normalizeOriginalAttemptIdentity({
  attempt = {},
  sourceIdentity = {},
  locator = null,
  contentDigest = null,
} = {}) {
  const originalId = originalAttemptId(attempt)
  const composite = attemptTuple(attempt, sourceIdentity)
  const identityUnknown = originalId == null
    && composite.attemptOrdinal == null
    && composite.unitId == null
  return {
    originalId,
    composite,
    derivedLocator: originalId == null,
    identityStatus: identityUnknown ? 'unknown' : 'present',
    locator,
    locators: listed(attempt.locators).length > 0 ? listed(attempt.locators) : (locator ? [locator] : []),
    contentDigest: contentDigest ?? attempt.contentDigest ?? null,
    attemptRef: sha256Hex(canonicalJson(composite)),
  }
}

export function tupleKey(tuple) {
  return [
    tuple.runFolderId ?? '',
    tuple.unitId ?? '',
    tuple.checkId ?? '',
    tuple.attemptOrdinal ?? '',
    tuple.originalId ?? '',
  ].join('\u001f')
}

function outcome(attempt) {
  return String(attempt?.result ?? attempt?.status ?? attempt?.outcome ?? '').toLowerCase()
}

function manifestUnits(history) {
  return new Map(listed(history?.manifest?.execution_units).map((unit) => [unit.unit_id, unit]))
}

function v2Attempts(history) {
  return listed(history?.v2?.attempts ?? history?.attempts).map((attempt) => ({
    ...attempt,
    id: originalAttemptId(attempt),
    scenarioId: attempt.scenarioId ?? attempt.checkId ?? null,
    result: outcome(attempt),
    rerunOf: attempt.rerunOf ?? null,
    artifact: productArtifactOf(attempt, history),
    productArtifact: productArtifactOf(attempt, history),
    identity: normalizeOriginalAttemptIdentity({
      attempt, locator: attempt.locator, contentDigest: attempt.contentDigest,
    }),
  }))
}

function v3Attempts(history) {
  return listed(history?.v3?.execution_units ?? history?.execution_units).flatMap((unit) =>
    listed(unit?.attempts).map((attempt) => ({
      ...attempt,
      id: originalAttemptId(attempt),
      scenarioId: attempt.scenarioId ?? attempt.checkId ?? unit.unit_id ?? unit.id ?? null,
      result: outcome(attempt),
      rerunOf: attempt.rerunOf ?? null,
    })))
}

export function collectExecutionAttempts(history) {
  if (history?.manifest?.coverage_contract_version !== 3) return [...v2Attempts(history), ...v3Attempts(history)]
  const units = manifestUnits(history)
  return listed(history?.journal?.events).map((event, index) => {
    const unit = units.get(event.unit_id) ?? {}
    const attempt = {
      ...event,
      id: originalAttemptId(event),
      scenarioId: event.unit_id ?? null,
      unitId: event.unit_id ?? null,
      checkIds: [...(unit.check_ids ?? [])],
      planId: history.manifest?.plan_sha256 ?? null,
      featureKey: history.task?.feature_id ?? history.run?.featureKey ?? null,
      result: outcome(event),
      completedAt: event.ts ?? null,
      artifact: productArtifactOf(event, history),
      productArtifact: productArtifactOf(event, history),
      toolProvenance: toolProvenance(history.run),
      rerunOf: event.rerunOf ?? null,
      derivedDisposition: isDerivedDisposition(event),
      locator: event.locator ?? `journal:${index}`,
      sourceIndex: index,
      releaseLabel: event.releaseLabel ?? history.run?.releaseLabel ?? null,
    }
    return { ...attempt, identity: normalizeOriginalAttemptIdentity({ attempt, locator: attempt.locator }) }
  })
}

export function executionSourceState(history) {
  if (history?.manifest?.coverage_contract_version === 3 && history?.journal) {
    return { contract: 'v3-manifest-journal' }
  }
  if (history?.sourceContract) return { contract: history.sourceContract, inventoryStatus: 'unknown' }
  if (history?.v2 || Array.isArray(history?.attempts)) return { contract: 'v2-adapter-input', inventoryStatus: 'unknown' }
  return { contract: 'unknown', inventoryStatus: 'unknown' }
}

export function manifestUnitList(history) {
  return [...manifestUnits(history).values()]
}
