import { isDeepStrictEqual } from 'node:util'
import { buildMetricRecord, withholdMetric } from './metric.mjs'

const COMPLETED = new Set(['passed', 'failed', 'pass', 'fail'])
const resultOf = (attempt) => String(attempt?.result ?? attempt?.status ?? '').toLowerCase()
const canonicalResultOf = (attempt) => ({ passed: 'pass', failed: 'fail' }[resultOf(attempt)] ?? resultOf(attempt))
const completed = (attempt) => COMPLETED.has(resultOf(attempt))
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

function contextOf(input, metricId) {
  return {
    snapshotId: input.snapshotId ?? null,
    sourceDigests: { ...(input.sourceDigests ?? {}) },
    cohortId: input.cohortId ?? null,
    metricId,
    unit: 'share',
    populationPolicy: 'historical-completed-attempts',
    attributionPolicy: 'global-unique',
    timeAnchor: 'historical-execution',
    uncertaintyMethod: 'none-exact-census',
    exclusions: [],
  }
}

function inventoryComplete(inventory) {
  return inventory?.status === 'complete'
}

function withheld(input, metricId, attempts, reason) {
  return withholdMetric({
    ...contextOf(input, metricId),
    numerator: membership([]),
    denominator: attempts ? membership(attempts) : null,
    missingness: { ids: [], count: 0, reason },
    reason,
  })
}

function metric(input, metricId, numerator, denominator, numeratorMembership = membership(numerator)) {
  const denominatorMembership = membership(denominator)
  return buildMetricRecord({
    ...contextOf(input, metricId),
    numerator: numeratorMembership,
    denominator: denominatorMembership,
    missingness: { ids: [], count: 0, reason: null },
    eligibility: 'eligible',
    status: 'computed',
    value: numeratorMembership.count / denominatorMembership.count,
    reason: null,
  })
}

function detectionYield(input, attempts) {
  if (!inventoryComplete(input.inventory)) return withheld(input, 'confirmed-test-detection-yield', attempts, 'execution-inventory-incomplete')
  if (attempts.length === 0) return withheld(input, 'confirmed-test-detection-yield', attempts, 'no-completed-attempts')
  const detected = attempts.filter((attempt) => attempt.confirmedFamilyId)
  return metric(input, 'confirmed-test-detection-yield', detected, attempts, familyMembership(detected))
}

function infrastructureShare(input, attempts) {
  if (!inventoryComplete(input.inventory)) return withheld(input, 'test-infrastructure-failure-share', attempts, 'execution-inventory-incomplete')
  if (attempts.length === 0) return withheld(input, 'test-infrastructure-failure-share', attempts, 'no-completed-attempts')
  return metric(input, 'test-infrastructure-failure-share', attempts.filter((attempt) => attempt.failureKind === 'infrastructure'), attempts)
}

export function buildExecutionMetrics(input = {}) {
  if (!Array.isArray(input.attempts)) {
    return [
      withheld(input, 'confirmed-test-detection-yield', null, 'missing-execution-input'),
      withheld(input, 'test-infrastructure-failure-share', null, 'missing-execution-input'),
    ]
  }
  const attempts = input.attempts.filter(completed)
  const identified = attempts.filter((attempt) => attempt.id)
  if (identified.length !== attempts.length) {
    return [
      withheld(input, 'confirmed-test-detection-yield', identified, 'missing-attempt-identity'),
      withheld(input, 'test-infrastructure-failure-share', identified, 'missing-attempt-identity'),
    ]
  }
  const sourceIdentified = input.attempts.filter((attempt) => attempt?.id)
  if (hasConflictingAttemptIdentity(sourceIdentified)) {
    return [
      withheld(input, 'confirmed-test-detection-yield', identified, 'conflicting-attempt-identity'),
      withheld(input, 'test-infrastructure-failure-share', identified, 'conflicting-attempt-identity'),
    ]
  }
  const unique = uniqueAttempts(identified)
  return [detectionYield(input, unique), infrastructureShare(input, unique)]
}
