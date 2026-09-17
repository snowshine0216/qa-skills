import { selectMatureMembers } from './cohorts.mjs'
import { filterPreReleasePredictors } from './predictors.mjs'

const SELECTED_ONLY = 'selected-only'

const hasTrustworthyAvailableAt = (value) =>
  typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value))

const selectedOnlyResult = () => ({
  status: 'not-evaluable',
  reason: 'selected-only-denominator',
  eligible: [],
  excluded: [],
})

const predictorIdSet = (measures, cutoffAt) => new Set(
  filterPreReleasePredictors({ measures, cutoffAt }).map((row) => row.id),
)

const measureFor = (unit, measuresById) => measuresById.get(unit.id) ?? unit

const exclusionReason = (measure) => (
  hasTrustworthyAvailableAt(measure?.availableAt)
    ? 'post-cutoff-predictor'
    : 'missing-availableAt'
)

const bucketExclusions = (rows, reason) => rows.map((row) => ({ id: row.id, reason }))

const knownBoolean = (value) => value === true || value === false

const knownOutcome = (value) => (
  value === true || value === false || value === 'escape' || value === 'no-known-escape'
)

function scopeMatches(unit, scope) {
  if (scope == null) return true
  if (scope.surface != null && unit.surface != null && unit.surface !== scope.surface) return false
  if (scope.artifact != null && unit.artifact != null && unit.artifact !== scope.artifact) return false
  if (scope.product != null && unit.product != null && unit.product !== scope.product) return false
  return true
}

function decideMature(unit, { allowed, measuresById, scope }) {
  const measure = measureFor(unit, measuresById)
  if (!allowed.has(unit.id)) {
    return { eligible: false, entry: { id: unit.id, reason: exclusionReason(measure) } }
  }
  const factor = measure.factor ?? unit.factor
  if (!knownBoolean(factor)) return { eligible: false, entry: { id: unit.id, reason: 'unknown-factor' } }
  if (!knownOutcome(unit.outcome)) return { eligible: false, entry: { id: unit.id, reason: 'unknown-outcome' } }
  if (!scopeMatches(unit, scope)) return { eligible: false, entry: { id: unit.id, reason: 'incompatible-scope' } }
  return {
    eligible: true,
    entry: {
      id: unit.id,
      factor,
      outcome: unit.outcome,
    },
  }
}

function contrastResult(eligible, excluded, matureCount) {
  if (eligible.length > 0) {
    return { status: 'eligible', reason: null, eligible, excluded }
  }
  return {
    status: 'not-evaluable',
    reason: matureCount === 0 ? 'immature-or-unresolved' : 'no-eligible-units',
    eligible,
    excluded,
  }
}

export function selectEligibleContrastUnits({
  units,
  windowDays,
  asOf,
  factors,
  cutoffAt,
  proofCoverage,
  overlapStatus,
  scope,
} = {}) {
  if ((proofCoverage ?? SELECTED_ONLY) === SELECTED_ONLY) return selectedOnlyResult()
  if (overlapStatus === 'unknown') return { status: 'not-evaluable', reason: 'unknown-overlap', eligible: [], excluded: [] }
  const list = Array.isArray(units) ? units : []
  if (list.length === 0) return { status: 'not-evaluable', reason: 'zero-controls', eligible: [], excluded: [] }
  const measures = Array.isArray(factors) ? factors : list
  const { mature, immature, unresolved } = selectMatureMembers({
    units: list,
    windowDays,
    asOf,
  })
  const allowed = predictorIdSet(measures, cutoffAt)
  const measuresById = new Map(measures.map((row) => [row.id, row]))
  const decided = mature.map((unit) => decideMature(unit, { allowed, measuresById, scope }))
  const eligible = decided.filter((row) => row.eligible).map((row) => row.entry)
  const excluded = [
    ...bucketExclusions(immature, 'immature'),
    ...bucketExclusions(unresolved, 'unresolved'),
    ...decided.filter((row) => !row.eligible).map((row) => row.entry),
  ]
  return contrastResult(eligible, excluded, mature.length)
}
