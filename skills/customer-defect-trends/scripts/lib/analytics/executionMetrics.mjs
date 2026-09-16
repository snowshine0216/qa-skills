import { isDeepStrictEqual } from 'node:util'
import { buildMetricRecord, withholdMetric } from './metric.mjs'

const COMPLETED = new Set(['passed', 'failed', 'pass', 'fail'])
const NEVER_ATTEMPTED = new Set(['skipped', 'never-attempted', 'not-attempted'])
const resultOf = (attempt) => String(attempt?.result ?? attempt?.status ?? '').toLowerCase()
const canonicalResultOf = (attempt) => ({ passed: 'pass', failed: 'fail' }[resultOf(attempt)] ?? resultOf(attempt))
const completed = (attempt) => COMPLETED.has(resultOf(attempt))
const neverAttempted = (attempt) => NEVER_ATTEMPTED.has(resultOf(attempt))
const actualAttempt = (attempt) => attempt != null && !neverAttempted(attempt)
const ids = (attempts) => [...new Set(attempts.map((attempt) => attempt.id).filter(Boolean))].sort()
const membership = (attempts) => {
  const memberIds = ids(attempts)
  return { ids: memberIds, count: memberIds.length }
}
const uniqueAttempts = (attempts) => [...new Map(attempts.map((attempt) => [attempt.id, attempt])).values()]
function attemptSemantics(attempt) {
  const {
    result: _result, status: _status, outcome: _outcome,
    failureKind: _failureKind, confirmedFamilyId: _confirmedFamilyId,
    applicable: _applicable, applicability: _applicability,
    ...identity
  } = attempt
  return {
    ...identity,
    result: canonicalResultOf(attempt),
    failureKind: attempt.failureKind ?? null,
    confirmedFamilyId: attempt.confirmedFamilyId ?? null,
  }
}
function hasConflictingAttemptIdentity(attempts) {
  const byId = new Map()
  for (const attempt of attempts) {
    const semantics = attemptSemantics(attempt)
    if (byId.has(attempt.id) && !isDeepStrictEqual(byId.get(attempt.id), semantics)) return true
    byId.set(attempt.id, semantics)
  }
  return false
}
const familyMembership = (attempts) => {
  const familyIds = [...new Set(attempts.map((attempt) => attempt.confirmedFamilyId).filter(Boolean))].sort()
  return { ids: familyIds, count: familyIds.length }
}

function applicabilityOf(attempt) {
  if (attempt?.applicable === true) return 'applicable'
  if (attempt?.applicable === false) return 'inapplicable'
  const status = attempt?.applicability?.status ?? attempt?.applicability
  if (status === 'applicable') return 'applicable'
  if (typeof status === 'string' && status.length > 0) return status
  return 'applicable'
}

const isApplicable = (attempt) => applicabilityOf(attempt) === 'applicable'

function contextOf(input, metricId, populationPolicy) {
  return {
    snapshotId: input.snapshotId ?? null,
    sourceDigests: { ...(input.sourceDigests ?? {}) },
    cohortId: input.cohortId ?? null,
    metricId,
    unit: 'share',
    populationPolicy,
    attributionPolicy: 'global-unique',
    timeAnchor: 'historical-execution',
    uncertaintyMethod: 'none-exact-census',
    exclusions: [],
  }
}

function inventoryComplete(inventory) {
  return inventory?.status === 'complete'
}

function withheld(input, metricId, attempts, reason, populationPolicy) {
  return withholdMetric({
    ...contextOf(input, metricId, populationPolicy),
    numerator: membership([]),
    denominator: attempts ? membership(attempts) : null,
    missingness: { ids: [], count: 0, reason },
    reason,
  })
}

function metric(input, metricId, numerator, denominator, populationPolicy, numeratorMembership = membership(numerator)) {
  const denominatorMembership = membership(denominator)
  return buildMetricRecord({
    ...contextOf(input, metricId, populationPolicy),
    numerator: numeratorMembership,
    denominator: denominatorMembership,
    missingness: { ids: [], count: 0, reason: null },
    eligibility: 'eligible',
    status: 'computed',
    value: numeratorMembership.count / denominatorMembership.count,
    reason: null,
  })
}

const DETECTION_POLICY = 'historical-applicable-completed-attempts'
const INFRA_POLICY = 'historical-actual-attempts'

function detectionYield(input, attempts) {
  if (!inventoryComplete(input.inventory)) {
    return withheld(input, 'confirmed-test-detection-yield', attempts, 'execution-inventory-incomplete', DETECTION_POLICY)
  }
  if (attempts.length === 0) {
    return withheld(input, 'confirmed-test-detection-yield', attempts, 'no-completed-attempts', DETECTION_POLICY)
  }
  const detected = attempts.filter((attempt) => attempt.confirmedFamilyId)
  return metric(input, 'confirmed-test-detection-yield', detected, attempts, DETECTION_POLICY, familyMembership(detected))
}

function infrastructureShare(input, attempts) {
  if (!inventoryComplete(input.inventory)) {
    return withheld(input, 'test-infrastructure-failure-share', attempts, 'execution-inventory-incomplete', INFRA_POLICY)
  }
  if (attempts.length === 0) {
    return withheld(input, 'test-infrastructure-failure-share', attempts, 'no-completed-attempts', INFRA_POLICY)
  }
  return metric(
    input,
    'test-infrastructure-failure-share',
    attempts.filter((attempt) => attempt.failureKind === 'infrastructure'),
    attempts,
    INFRA_POLICY,
  )
}

function identifiedOf(attempts) {
  return attempts.filter((attempt) => attempt.id)
}

export function buildExecutionMetrics(input = {}) {
  if (!Array.isArray(input.attempts)) {
    return [
      withheld(input, 'confirmed-test-detection-yield', null, 'missing-execution-input', DETECTION_POLICY),
      withheld(input, 'test-infrastructure-failure-share', null, 'missing-execution-input', INFRA_POLICY),
    ]
  }
  const actual = input.attempts.filter(actualAttempt)
  const completedApplicable = actual.filter((attempt) => completed(attempt) && isApplicable(attempt))
  const identifiedActual = identifiedOf(actual)
  const identifiedCompleted = identifiedOf(completedApplicable)
  if (identifiedActual.length !== actual.length || identifiedCompleted.length !== completedApplicable.length) {
    return [
      withheld(input, 'confirmed-test-detection-yield', identifiedCompleted, 'missing-attempt-identity', DETECTION_POLICY),
      withheld(input, 'test-infrastructure-failure-share', identifiedActual, 'missing-attempt-identity', INFRA_POLICY),
    ]
  }
  const sourceIdentified = input.attempts.filter((attempt) => attempt?.id)
  if (hasConflictingAttemptIdentity(sourceIdentified)) {
    return [
      withheld(input, 'confirmed-test-detection-yield', identifiedCompleted, 'conflicting-attempt-identity', DETECTION_POLICY),
      withheld(input, 'test-infrastructure-failure-share', identifiedActual, 'conflicting-attempt-identity', INFRA_POLICY),
    ]
  }
  return [
    detectionYield(input, uniqueAttempts(identifiedCompleted)),
    infrastructureShare(input, uniqueAttempts(identifiedActual)),
  ]
}
