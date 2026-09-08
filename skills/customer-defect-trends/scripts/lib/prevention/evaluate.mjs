import { cohortAgeDays } from '../analytics/cohorts.mjs'
import { describeTwoByTwo } from '../analytics/findings.mjs'
import { buildMetricRecord } from '../analytics/metric.mjs'
import { filterPreReleasePredictors } from '../analytics/predictors.mjs'
import { EVALUATION_SCHEMA_VERSION } from './schema.mjs'

const withheldValue = (reason) => Object.freeze({ status: 'withheld', reason, value: null })
const CAUSAL_SAVINGS = withheldValue('causal-savings-not-estimated')
const PREVENTED_DEFECTS = withheldValue('prevented-defect-totals-not-estimated')
const FREEZE_KEYS = [
  'eligibleScope', 'adoptionStart', 'exposureUnit',
  'recurrenceDefinition', 'observationHorizon', 'checkpoint',
]
const COST_KEYS = ['executionTime', 'falseAlarms', 'maintenance', 'reviewDelay']
const isIso = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const refused = (reason) => ({ frozen: false, reason })
const labeled = (label, reason) => ({ label, reason })

export const withholdCausalSavings = (_input) => ({ ...CAUSAL_SAVINGS })

const freezeFieldsMissing = (spec) =>
  FREEZE_KEYS.some((key) => spec?.[key] == null || spec[key] === '')
  || !isIso(spec.adoptionStart)
  || !isIso(spec.checkpoint)
  || !Number.isFinite(spec.observationHorizon)
  || spec.observationHorizon <= 0

export function freezeEvaluation(spec = {}) {
  if (spec.inspectedOutcomes === true) return refused('outcomes-already-inspected')
  if (freezeFieldsMissing(spec)) return refused('evaluation-prerequisites-missing')
  return {
    frozen: true,
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    evaluation: {
      ...Object.fromEntries(FREEZE_KEYS.map((key) => [key, spec[key]])),
      cutoffAt: spec.cutoffAt ?? spec.adoptionStart,
      frozen: true,
    },
  }
}

const definitionMismatch = (row, definition = {}) =>
  (definition.familyId != null && row.familyId !== definition.familyId)
  || (definition.mechanismId != null && row.mechanismId !== definition.mechanismId)

const historicalReason = (row, startMs) => {
  if (row?.historicalReuse === true) return 'historical-reuse'
  const occurredAt = Date.parse(row?.occurredAt)
  return !Number.isFinite(occurredAt) || occurredAt < startMs ? 'before-adoption-start' : null
}

function partitionOccurrences(occurrences, evaluation) {
  const startMs = Date.parse(evaluation?.adoptionStart)
  return (occurrences ?? []).reduce((acc, row) => {
    const historical = historicalReason(row, startMs)
    if (historical) return { ...acc, exclusions: [...acc.exclusions, { id: row.id, reason: historical }] }
    if (definitionMismatch(row, evaluation?.recurrenceDefinition)) {
      return { ...acc, exclusions: [...acc.exclusions, { id: row.id, reason: 'out-of-definition' }] }
    }
    if (row?.independentlyObserved !== true) return acc
    return { ...acc, counted: [...acc.counted, row] }
  }, { counted: [], exclusions: [] })
}

function recurrenceDecision({ evaluation, exposure, asOf, count }) {
  if (!Number.isFinite(exposure?.quantity) || exposure.quantity <= 0) {
    return { status: 'inconclusive', value: null, reason: 'insufficient-exposure' }
  }
  const age = cohortAgeDays({ deliveredAt: evaluation?.adoptionStart, asOf })
  if (age == null || age < evaluation.observationHorizon) {
    return { status: 'inconclusive', value: null, reason: 'immature-observation' }
  }
  return { status: 'computed', value: count, reason: null }
}

export function measureRecurrence({ evaluation, occurrences, exposure, asOf } = {}) {
  const { counted, exclusions } = partitionOccurrences(occurrences, evaluation)
  const ids = counted.map((row) => row.id).filter(Boolean)
  return buildMetricRecord({
    metricId: 'recurrence',
    unit: 'count',
    numerator: { ids, count: ids.length },
    denominator: Number.isFinite(exposure?.quantity) ? { quantity: exposure.quantity } : null,
    exclusions,
    window: { days: evaluation?.observationHorizon ?? null, asOf: asOf ?? null },
    ...recurrenceDecision({ evaluation, exposure, asOf, count: ids.length }),
  })
}

const predictorLike = (row) =>
  row?.kind != null || row?.availableAt != null || row?.retrievedAt != null || row?.mtime != null

function retainRows(rows, cutoffAt) {
  const list = rows ?? []
  const rest = list.filter((row) => !predictorLike(row))
  const kept = filterPreReleasePredictors({ measures: list.filter(predictorLike), cutoffAt })
  return [...rest, ...kept]
}

const contrastRow = (row, adopted) => ({
  id: row.id,
  factor: adopted === true,
  outcome: row.recurrence === true || row.outcome === true,
})

export function compareOutcomes({
  evaluation, adoptedRows, comparisonRows, interval, compositionChange, exposureComparable,
} = {}) {
  const rows = [
    ...retainRows(adoptedRows, evaluation?.cutoffAt).map((row) => contrastRow(row, true)),
    ...retainRows(comparisonRows, evaluation?.cutoffAt).map((row) => contrastRow(row, false)),
  ]
  const finding = describeTwoByTwo({ rows, interval })
  const blocked = compositionChange === true || exposureComparable === false
  return {
    ...finding,
    claimKind: 'association',
    metricId: 'observed-outcome-comparison',
    status: blocked ? 'not-evaluable' : finding.table.status,
    reason: blocked ? 'incomparable-exposure-or-composition' : finding.table.reason,
    causalSavings: withholdCausalSavings(),
    preventedDefects: { ...PREVENTED_DEFECTS },
  }
}

const adoptionEmpty = (adoption) =>
  adoption?.status === 'withheld' || adoption?.denominator == null || adoption?.denominator?.count === 0

const groupsPresent = (table) =>
  table != null && (table.n11 + table.n10) > 0 && (table.n01 + table.n00) > 0

export function labelEffectiveness({ verification, adoption, recurrence, comparison } = {}) {
  if (verification == null || adoption == null) {
    return labeled('not-evaluable', 'completion-is-not-effectiveness')
  }
  if (verification.status !== 'verified' || adoptionEmpty(adoption)) {
    return labeled(
      'inconclusive',
      verification.status !== 'verified' ? 'verification-not-verified' : 'adoption-denominator-empty',
    )
  }
  if (comparison?.status === 'not-evaluable' || comparison?.reason === 'incomparable-exposure-or-composition') {
    return labeled('not-evaluable', 'incomparable-exposure-or-composition')
  }
  if (recurrence?.reason === 'insufficient-exposure' || recurrence?.reason === 'immature-observation') {
    return labeled('inconclusive', recurrence.reason)
  }
  if (groupsPresent(comparison?.table) && comparison?.claimKind === 'association') {
    return labeled('observed-association', null)
  }
  if (recurrence?.status === 'computed' && recurrence.value === 0) {
    return labeled('inconclusive', 'zero-recurrence-is-not-prevention')
  }
  return labeled('inconclusive', recurrence?.reason ?? comparison?.reason ?? null)
}

export function evaluateOutcomes(input = {}) {
  if (input.evaluation?.frozen !== true) {
    return { status: 'not-evaluable', reason: 'evaluation-not-frozen' }
  }
  const recurrence = measureRecurrence(input)
  const comparison = compareOutcomes(input)
  const effectiveness = labelEffectiveness({ ...input, recurrence, comparison })
  const result = {
    status: effectiveness.label === 'not-evaluable' ? 'not-evaluable' : 'computed',
    reason: effectiveness.label === 'not-evaluable' ? effectiveness.reason : null,
    evaluation: input.evaluation,
    predictors: filterPreReleasePredictors({
      measures: input.measures,
      cutoffAt: input.evaluation.cutoffAt,
    }),
    recurrence,
    comparison,
    effectiveness,
    causalSavings: withholdCausalSavings(),
    preventedDefects: { ...PREVENTED_DEFECTS },
  }
  if (!input.costs) return result
  return {
    ...result,
    costs: Object.fromEntries(COST_KEYS.map((key) => [key, input.costs[key]])),
  }
}
