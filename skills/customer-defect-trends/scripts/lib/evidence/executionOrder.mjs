import { validateArtifactEquivalence } from '../delivery/equivalence.mjs'
import {
  attemptOrdinal,
  attemptTuple,
  copyProductIdentity,
  isDerivedDisposition,
  listed,
  normalizeOriginalAttemptIdentity,
  originalAttemptId,
  productArtifactOf,
  toolProvenance,
  tupleKey,
} from './executionIdentity.mjs'

export const COMPLETED = new Set(['pass', 'passed', 'fail', 'failed'])

export function outcomeOf(attempt) {
  return String(attempt?.result ?? attempt?.status ?? attempt?.outcome ?? '').toLowerCase()
}

export function isCompletedOutcome(value) {
  return COMPLETED.has(outcomeOf({ result: value }) || String(value).toLowerCase())
}

export function occurredAt(attempt) {
  return attempt?.finishedAt ?? attempt?.completedAt ?? attempt?.availableAt ?? attempt?.ts ?? null
}

function orderKey(event, index) {
  const time = Date.parse(occurredAt(event) ?? '')
  return {
    time: Number.isFinite(time) ? time : null,
    generation: Number.isInteger(event?.generation) ? event.generation : null,
    ordinal: attemptOrdinal(event),
    index,
  }
}

function compareKeys(left, right) {
  if (left.time != null && right.time != null && left.time !== right.time) return left.time - right.time
  if (left.generation != null && right.generation != null && left.generation !== right.generation) {
    return left.generation - right.generation
  }
  if (left.ordinal != null && right.ordinal != null && left.ordinal !== right.ordinal) return left.ordinal - right.ordinal
  return left.index - right.index
}

function sequenceAuthority(event) {
  return Number.isInteger(event?.generation) || Number.isInteger(event?.attempt)
}

function equalTimeConflict(rows) {
  return rows.some((row, index) => rows.slice(index + 1).some((other) => {
    if (row.key.time == null || row.key.time !== other.key.time) return false
    if (sequenceAuthority(row.event) && sequenceAuthority(other.event)
      && (row.key.generation !== other.key.generation || row.key.ordinal !== other.key.ordinal)) {
      return false
    }
    const left = outcomeOf(row.event)
    const right = outcomeOf(other.event)
    return left !== right && COMPLETED.has(left) && COMPLETED.has(right)
  }))
}

export function orderExecutionEvents(events = [], { authoritative = false } = {}) {
  const copied = listed(events).map((event) => ({ ...event }))
  const rows = copied.map((event, index) => ({ event, index, key: orderKey(event, index) }))
  if (authoritative) return { events: copied, conflict: false, order: 'source' }
  if (rows.some((row) => row.key.time == null)) return { events: copied, conflict: false, order: 'source' }
  const sorted = [...rows].sort((left, right) => compareKeys(left.key, right.key))
  return {
    events: sorted.map((row) => row.event),
    conflict: equalTimeConflict(rows),
    order: 'timestamp',
  }
}

export function reconcileAttemptCopies(attempts = []) {
  const groups = new Map()
  listed(attempts).forEach((attempt) => {
    const key = tupleKey(attemptTuple(attempt, attempt.sourceIdentity ?? {}))
    groups.set(key, [...(groups.get(key) ?? []), attempt])
  })
  return [...groups.values()].map((group) => {
    const locators = [...new Set(group.flatMap((row) => listed(row.locators).length > 0 ? row.locators : [row.locator].filter(Boolean)))]
    const digests = [...new Set(group.map((row) => row.contentDigest).filter(Boolean))]
    const outcomes = [...new Set(group.map((row) => outcomeOf(row)))]
    const conflict = (digests.length > 1 || outcomes.length > 1) && group.length > 1
    const ids = [...new Set(group.map((row) => originalAttemptId(row)).filter(Boolean))]
    const missing = group.some((row) => originalAttemptId(row) == null && attemptOrdinal(row) == null)
    return {
      ...group[0],
      locators,
      copies: group.length,
      conflict,
      identityStatus: missing ? 'unknown' : 'present',
      actualCount: conflict || missing ? 0 : 1,
      members: group,
      duplicateIds: ids.length === 1 && group.length > 1,
    }
  })
}

export function actualAttemptCount(rows = []) {
  return listed(rows).filter((row) => !isDerivedDisposition(row) && row.actualCount !== 0 && row.identityStatus !== 'unknown').length
}

export function dimension(status, reason, evidenceIds = []) {
  return { status, reason, evidenceIds }
}

function contextValue(history, complaint, name, nested) {
  if (nested) return complaint?.dataUpgrade?.[name] ?? history?.task?.dataUpgrade?.[name] ?? null
  return complaint?.[name] ?? history?.task?.[name] ?? null
}

function contextDimension(name, expected, actual) {
  if (expected == null || expected === 'not-required') return dimension('applicable', 'not-required')
  if (actual == null) return dimension('unknown', `missing-${name}`)
  if (actual !== expected) return dimension('not-applicable', `${name}-mismatch`)
  return dimension('applicable', `${name}-match`)
}

function productDimension(attempt, { history, deliveredArtifact, equivalence, complaint, source }) {
  const tested = productArtifactOf(attempt, history)
  const delivered = copyProductIdentity(deliveredArtifact)
  const requires = source.contract === 'v3-manifest-journal'
    || source.contract === 'legacy-scenario-attempts' || delivered?.digest != null
  if (!requires && delivered?.digest == null) return dimension('applicable', 'injected-adapter')
  if (tested?.digest == null || delivered?.digest == null) return dimension('unknown', 'missing-product-identity')
  if (tested.digest === delivered.digest) return dimension('applicable', 'product-identity-match')
  if (equivalence == null) return dimension('not-applicable', 'product-identity-mismatch')
  const proof = validateArtifactEquivalence(equivalence, { tested, delivered, complaint })
  if (proof.status === 'applicable_equivalent') return dimension('applicable', proof.reason, proof.evidenceIds)
  return dimension('unknown', proof.reason)
}

function planDimension(attempt, planIdentity) {
  const planIds = [planIdentity?.id, planIdentity?.digest].filter(Boolean)
  if (planIds.length === 0) return dimension('applicable', 'no-selected-plan')
  if (!attempt.planId) return dimension('unknown', 'missing-plan-identity')
  if (!planIds.includes(attempt.planId)) return dimension('not-applicable', 'plan-identity-mismatch')
  return dimension('applicable', 'plan-identity-match')
}

function temporalDimension(attempt, cutoffAt) {
  if (!cutoffAt) return dimension('applicable', 'no-cutoff')
  const time = Date.parse(occurredAt(attempt) ?? '')
  if (!Number.isFinite(time)) return dimension('unknown', 'missing-attempt-time')
  if (time > Date.parse(cutoffAt)) return dimension('not-applicable', 'postdates-cutoff')
  return dimension('applicable', 'before-cutoff')
}

function foldDimensions(dimensions) {
  const values = Object.values(dimensions)
  if (values.some((row) => row.status === 'not-applicable')) return 'not-applicable'
  if (values.some((row) => row.status === 'unknown')) return 'unknown'
  return 'applicable'
}

function exclusionReason(applicability, status) {
  if (applicability.temporal.reason === 'postdates-cutoff') return 'postdates-cutoff'
  if (applicability.plan.reason === 'plan-identity-mismatch') return 'plan-identity-mismatch'
  if (applicability.productIdentity.reason === 'product-identity-mismatch') return 'product-identity-mismatch'
  if (status !== 'unknown') return null
  if (applicability.temporal.reason === 'missing-attempt-time') return 'missing-attempt-time'
  if (applicability.plan.reason === 'missing-plan-identity') return 'missing-plan-identity'
  return applicability.productIdentity.reason
}

export function assessExecutionAttempt(attempt, context) {
  const { planIdentity, cutoffAt, deliveredArtifact, history, source, complaint, equivalence } = context
  const applicability = {
    temporal: temporalDimension(attempt, cutoffAt),
    productIdentity: productDimension(attempt, { history, deliveredArtifact, equivalence, complaint, source }),
    behavior: contextDimension('behavior', complaint?.behavior, contextValue(history, complaint, 'behavior')),
    surface: contextDimension('surface', complaint?.surface, contextValue(history, complaint, 'surface')),
    configuration: contextDimension('configuration', complaint?.configuration, contextValue(history, complaint, 'configuration')),
    dataUpgrade: contextDimension('data', complaint?.dataUpgrade?.data, contextValue(history, complaint, 'data', true)),
    plan: planDimension(attempt, planIdentity),
  }
  const status = foldDimensions(applicability)
  const reason = exclusionReason(applicability, status)
  const identity = attempt.identity ?? normalizeOriginalAttemptIdentity({ attempt })
  return {
    ...attempt,
    identityStatus: identity.identityStatus,
    identity,
    applicability: { ...applicability, status, reason },
    reason,
    productArtifact: productArtifactOf(attempt, history),
    toolProvenance: attempt.toolProvenance ?? toolProvenance(history.run),
  }
}
