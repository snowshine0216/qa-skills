import { cohortAgeDays } from '../analytics/cohorts.mjs'
import { buildMetricRecord } from '../analytics/metric.mjs'
import { measureAdoption, measurePreventiveExecution } from './adoption.mjs'
import { compareOutcomes, measureRecurrence, withholdCausalSavings } from './evaluate.mjs'
import { ACTION_STATES } from './schema.mjs'

const CLOSED = new Set(['withdrawn', 'retired', 'rejected'])
const APPROVED_STATES = new Set(['approved', 'implemented', 'revised', 'blocked'])
const PROCESS_TYPES = new Set(['execution-selection', 'signal-handling'])

const idsOf = (actions) => actions.map((action) => action.actionId).filter(Boolean)

const membership = (actions) => {
  const ids = idsOf(actions)
  return { ids, count: ids.length }
}

const isApproved = (action) =>
  action?.state === 'approved'
  || (action?.approval != null && APPROVED_STATES.has(action.state))

function shareRecord({ metricId, numerator, denominator, extra = {} }) {
  const record = buildMetricRecord({
    metricId,
    unit: 'share',
    numerator: membership(numerator),
    denominator: membership(denominator),
    status: 'computed',
    value: denominator.length > 0 ? numerator.length / denominator.length : null,
    reason: denominator.length === 0 ? 'no-denominator' : null,
  })
  return { ...record, ...extra }
}

function partitionApproved(actions, typePred) {
  const approved = (actions ?? []).filter((action) => isApproved(action) && typePred(action))
  const ineligible = approved.filter((action) => action.replayEligible === false)
  const eligible = approved.filter((action) => action.replayEligible !== false)
  const unknown = eligible.filter((action) => action.verification?.status == null)
  const verified = eligible.filter((action) => action.verification?.status === 'verified')
  return { ineligible, eligible, unknown, verified }
}

function verificationShare(metricId, actions, typePred) {
  const { ineligible, eligible, unknown, verified } = partitionApproved(actions, typePred)
  return shareRecord({
    metricId,
    numerator: verified,
    denominator: eligible,
    extra: {
      ineligible: { ids: idsOf(ineligible), count: ineligible.length },
      unknown: { ids: idsOf(unknown), count: unknown.length },
    },
  })
}

export function measureThroughput({ actions, asOf } = {}) {
  const list = actions ?? []
  const countsByState = Object.fromEntries(
    ACTION_STATES.map((state) => [state, list.filter((action) => action.state === state).length]),
  )
  const open = list.filter((action) => !CLOSED.has(action.state))
  return {
    ...buildMetricRecord({
      metricId: 'approval-completion-throughput',
      unit: 'count',
      numerator: membership(open),
      denominator: membership(list),
      status: 'computed',
      value: list.length,
      reason: null,
    }),
    countsByState,
    openAgeDays: open.map((action) => ({
      actionId: action.actionId,
      days: cohortAgeDays({
        deliveredAt: action.approval?.createdAt ?? action.createdAt,
        asOf,
      }),
    })),
  }
}

export function measureDetectionVerification({ actions } = {}) {
  return verificationShare(
    'mechanism-detection-verification',
    actions,
    (action) => action.actionType === 'detection',
  )
}

export function measureProcessVerification({ actions } = {}) {
  return verificationShare(
    'process-control-verification',
    actions,
    (action) => PROCESS_TYPES.has(action.actionType),
  )
}

export function measureRepairVerification({ actions } = {}) {
  const repairs = (actions ?? []).filter((action) => action.actionType === 'evidence-repair')
  const restored = repairs.filter((action) =>
    action.verification?.status === 'verified'
    || (action.restoration?.identityRestored === true
      && action.restoration?.completenessRestored === true),
  )
  return {
    ...shareRecord({
      metricId: 'evidence-repair-verification',
      numerator: restored,
      denominator: repairs,
    }),
    preventsDefects: false,
  }
}

function adoptionMetric(input) {
  if (input.adoption?.metricId === 'control-adoption') return input.adoption
  const source = input.adoption?.eligibleSubsequent != null ? input.adoption : input
  if (source.eligibleSubsequent == null) return null
  return measureAdoption(source)
}

function executionMetric(input) {
  if (input.execution?.metricId === 'applicable-preventive-execution') return input.execution
  const source = input.execution?.requiredCells != null ? input.execution : input
  if (source.requiredCells == null) return null
  return measurePreventiveExecution(source)
}

function observedOutcomeMetric(comparison) {
  const table = comparison.table ?? {}
  const nEligible = comparison.nEligible
    ?? (table.n11 ?? 0) + (table.n10 ?? 0) + (table.n01 ?? 0) + (table.n00 ?? 0)
  return {
    ...buildMetricRecord({
      metricId: 'observed-outcome-comparison',
      unit: 'count',
      status: comparison.status ?? 'computed',
      reason: comparison.reason ?? null,
      value: table.riskDifference ?? null,
      numerator: { count: table.n11 ?? 0 },
      denominator: { count: nEligible },
    }),
    claimKind: 'association',
    causalSavings: withholdCausalSavings(),
    preventedDefects: {
      status: 'withheld',
      reason: 'prevented-defect-totals-not-estimated',
      value: null,
    },
  }
}

function outcomeMetrics(input) {
  const evaluation = input.evaluation?.frozen === true ? input.evaluation : null
  if (evaluation == null) return []
  const records = []
  if (input.occurrences != null || input.exposure != null) {
    records.push(measureRecurrence({ ...input, evaluation }))
  }
  if (input.adoptedRows != null || input.comparisonRows != null) {
    records.push(observedOutcomeMetric(compareOutcomes({ ...input, evaluation })))
  }
  return records
}

function verificationMetrics(actions) {
  const records = []
  if (actions.some((action) => action.actionType === 'detection')) {
    records.push(measureDetectionVerification({ actions }))
  }
  if (actions.some((action) => PROCESS_TYPES.has(action.actionType))) {
    records.push(measureProcessVerification({ actions }))
  }
  if (actions.some((action) => action.actionType === 'evidence-repair')) {
    records.push(measureRepairVerification({ actions }))
  }
  return records
}

export function assemblePreventionMetrics(input = {}) {
  const actions = input.actions ?? []
  const records = []
  if (actions.length > 0) {
    records.push(measureThroughput({ actions, asOf: input.asOf }))
    records.push(...verificationMetrics(actions))
  }
  const adoption = adoptionMetric(input)
  if (adoption) records.push(adoption)
  const execution = executionMetric(input)
  if (execution) records.push(execution)
  records.push(...outcomeMetrics(input))
  return records
}
