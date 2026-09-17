import { freezeDeep } from '../evidence/coverageCellIdentity.mjs'
import { validateAcquisitionReceipt } from '../evidence/acquisitionReceipt.mjs'
import { ANALYTICS_INPUT_SCHEMA } from './inputContract.mjs'

const BLOCKED = new Set([
  'permission-denied', 'unreachable', 'unsupported-format', 'identity-unresolved',
])
const RANK = Object.freeze({
  'not-attempted': 0,
  blocked: 1,
  'captured-partial': 2,
  'unavailable-after-search': 3,
  deferred: 4,
  'captured-complete': 5,
})

function listed(value) {
  return Array.isArray(value) ? value : []
}

function copyRecords(value) {
  return listed(value).map((row) => ({ ...row }))
}

function receiptFor(receipts, field) {
  return receipts.find((row) => row.sourceKind === field.sourceKind) ?? null
}

function partialReason(receipt) {
  if (receipt.truncated === true || receipt.serverHasMore === true || receipt.continuation != null) {
    return receipt.reason ?? 'pagination-budget-exhausted'
  }
  return receipt.reason ?? 'incomplete-scope'
}

function capturedState(receipt) {
  if (receipt.status === 'not-found-in-scope' && receipt.scope?.complete === true) {
    return { status: 'unavailable-after-search', reason: 'no-results-in-complete-scope' }
  }
  if (receipt.status === 'captured' && receipt.scope?.complete === true && receipt.itemCount === 0) {
    return { status: 'unavailable-after-search', reason: 'no-results-in-complete-scope' }
  }
  if (receipt.status === 'captured' && receipt.scope?.complete === true) {
    return { status: 'captured-complete', reason: null }
  }
  return { status: 'captured-partial', reason: partialReason(receipt) }
}

function fieldState(receipt, field) {
  const base = {
    fieldPath: field.fieldPath,
    sourceKind: field.sourceKind,
    receiptId: receipt?.receiptId ?? null,
  }
  if (receipt == null || receipt.status === 'not-attempted') {
    return { ...base, status: 'not-attempted', reason: receipt?.reason ?? 'not-attempted' }
  }
  if (BLOCKED.has(receipt.status)) {
    return { ...base, status: 'blocked', reason: receipt.status }
  }
  if (receipt.status === 'historical-version-unavailable') {
    return { ...base, status: 'unavailable-after-search', reason: 'historical-version-unavailable' }
  }
  if (receipt.status === 'truncated' || receipt.truncated === true
    || receipt.serverHasMore === true || receipt.continuation != null) {
    return { ...base, status: 'captured-partial', reason: partialReason(receipt) }
  }
  return { ...base, ...capturedState(receipt) }
}

function summaryOf(states, deferred) {
  if (deferred) return 'deferred'
  if (states.length === 0) return 'not-attempted'
  return states.reduce((lowest, row) => (
    RANK[row.status] < RANK[lowest] ? row.status : lowest
  ), 'captured-complete')
}

function missingFrom(states) {
  return states
    .filter((row) => row.status === 'not-attempted')
    .map((row) => ({
      reason: 'not-attempted',
      fieldPath: row.fieldPath,
      sourceKind: row.sourceKind,
    }))
}

export function deriveAcquisitionReadiness(receipts = [], requiredScope = {}) {
  const validated = listed(receipts).map((row) => validateAcquisitionReceipt(row))
  const fields = listed(requiredScope.fields)
  const deferred = requiredScope.metricId === 'customer-first-discovery-share'
    || requiredScope.deferred === true
  const states = fields.map((field) => fieldState(receiptFor(validated, field), field))
  const status = summaryOf(states, deferred)
  const limiting = states.filter((row) => row.status !== 'captured-complete')
  const primary = states.find((row) => row.status === status)
  return freezeDeep({
    input: {
      readiness: {
        status,
        reason: deferred ? 'customer-first-discovery-deferred' : (primary?.reason ?? status),
        reasons: [...new Set(limiting.map((row) => row.reason).filter(Boolean))],
        receiptIds: validated.map((row) => row.receiptId),
        mappingVersion: ANALYTICS_INPUT_SCHEMA,
        nextAction: validated.find((row) => row.nextAction != null)?.nextAction ?? null,
        limiting,
      },
      metrics: copyRecords(requiredScope.metrics),
      release: requiredScope.release ? { ...requiredScope.release } : null,
    },
    exclusions: limiting.map((row) => ({
      kind: 'acquisition',
      reason: row.status,
      fieldPath: row.fieldPath,
    })),
    missingRequirements: missingFrom(states),
  })
}
