import { classifyCoverage } from '../delivery/coverage.mjs'
import { buildMetricRecord, withholdMetric } from './metric.mjs'
import { filterPreReleasePredictors } from './predictors.mjs'

const COMPLETED = new Set(['passed', 'failed', 'pass', 'fail'])
const PASSED = new Set(['passed', 'pass'])

const BASE_FIELDS = {
  populationPolicy: 'applicable-requirement-inventory',
  attributionPolicy: 'global-unique',
  timeAnchor: 'artifact-delivery',
  uncertaintyMethod: 'none-exact-census',
  exclusions: [],
  unit: 'share',
}

const checkId = (check) => check.scenarioId ?? check.id
const checkResult = (check) => String(check.result ?? check.status ?? '').toLowerCase()
const isCompleted = (check) => COMPLETED.has(checkResult(check))
const isPassing = (check) => PASSED.has(checkResult(check))
const isApplicableCheck = (check) => check.applicable !== false
const cellId = (cell, index) => cell.id ?? cell.scenarioId ?? `cell-${index}`
const membership = (ids) => ({ ids: [...ids], count: ids.length })

const timeMs = (value) => {
  if (value == null) return null
  const ms = Date.parse(value)
  return Number.isNaN(ms) ? null : ms
}

const checkMatchesCell = (check, cell) => {
  const id = checkId(check)
  return id === cell.id || id === cell.scenarioId
}

const relatedChecks = (cell, checks) =>
  checks.filter((check) => isApplicableCheck(check) && checkMatchesCell(check, cell))

const contradictionCounts = (check, cutoffAt) => {
  const at = timeMs(check.contradictoryFailureAt)
  if (at == null) return false
  const cutoff = timeMs(cutoffAt)
  return !(cutoff != null && at > cutoff)
}

const cellHasCompleted = (cell, checks) => relatedChecks(cell, checks).some(isCompleted)

const cellHasApplicablePass = (cell, checks, cutoffAt) => {
  const related = relatedChecks(cell, checks)
  if (!related.some(isPassing)) return false
  return !related.some((check) => contradictionCounts(check, cutoffAt))
}

function behavioralShares(behavioral) {
  const A = behavioral.numerator ?? 0
  const G = behavioral.gap ?? 0
  const U = behavioral.unknown ?? 0
  const Q = A + G + U
  if (Q === 0) {
    return {
      ...behavioral,
      A: 0,
      G: 0,
      U: 0,
      Q: 0,
      confirmedShare: null,
      resolvedShare: null,
      conditionalShare: null,
      missingnessBounds: null,
    }
  }
  const confirmedShare = A / Q
  const known = A + G
  return {
    ...behavioral,
    A,
    G,
    U,
    Q,
    confirmedShare,
    resolvedShare: (A + G) / Q,
    conditionalShare: known === 0 ? null : A / known,
    missingnessBounds: [confirmedShare, (A + U) / Q],
  }
}

function metricContext(input) {
  return {
    snapshotId: input.snapshotId,
    cohortId: input.cohortId,
    sourceDigests: input.sourceDigests,
    window: input.window ?? null,
  }
}

function withholdCoverage(context, metricId, reason, extra = {}) {
  return withholdMetric({
    ...BASE_FIELDS,
    ...context,
    metricId,
    reason,
    eligibility: 'not-evaluable',
    ...extra,
  })
}

function coverageMetric(context, fields) {
  return buildMetricRecord({
    ...BASE_FIELDS,
    ...context,
    eligibility: 'eligible',
    status: 'computed',
    reason: null,
    ...fields,
  })
}

function executedChecksForCutoff(checks, cutoffAt) {
  const list = Array.isArray(checks) ? checks : []
  if (cutoffAt == null) return list
  const measures = list.map((check) => ({ ...check, availableAt: check.availableAt ?? null }))
  return filterPreReleasePredictors({ measures, cutoffAt })
}

function partitionCells(cells, checks, cutoffAt) {
  const list = Array.isArray(cells) ? cells : []
  const checkList = executedChecksForCutoff(checks, cutoffAt)
  const allIds = list.map(cellId)
  const coveredIds = list.filter((cell) => (cell.status ?? (cell.covered === true ? 'covered' : null)) === 'covered').map(cellId)
  const unknownIds = list.filter((cell) => (cell.status ?? 'unknown') === 'unknown' && cell.covered !== true && cell.covered !== false).map(cellId)
  const executedIds = list.filter((cell) => cellHasCompleted(cell, checkList)).map(cellId)
  const passedIds = list.filter((cell) => cellHasApplicablePass(cell, checkList, cutoffAt)).map(cellId)
  return { allIds, coveredIds, unknownIds, executedIds, passedIds }
}

function inventoryMetric(context, metricId, numeratorIds, denominatorIds, unknownIds, value) {
  if (denominatorIds.length === 0) {
    return withholdCoverage(context, metricId, 'no-requirement-inventory', {
      numerator: membership(numeratorIds),
      denominator: null,
    })
  }
  return coverageMetric(context, {
    metricId,
    numerator: membership(numeratorIds),
    denominator: membership(denominatorIds),
    missingness: {
      ids: [...unknownIds],
      count: unknownIds.length,
      reason: unknownIds.length > 0 ? 'unknown-cells' : null,
    },
    value,
  })
}

function changedCodeMetric(context, classified) {
  const covered = classified.changedCode.numerator
  const instrumented = classified.instrumentation.numerator
  if (!Number.isFinite(instrumented) || instrumented === 0 || !Number.isFinite(covered)) {
    return withholdCoverage(context, 'changed-code-coverage', classified.changedCode.reason ?? 'missing-instrumentation', {
      populationPolicy: 'instrumented-changed-lines',
      numerator: { quantity: Number.isFinite(covered) ? covered : 0, unit: 'line' },
      denominator: null,
    })
  }
  const eligible = classified.instrumentation.denominator
  const partial = classified.instrumentation.status === 'partial'
  return coverageMetric(context, {
    metricId: 'changed-code-coverage',
    populationPolicy: 'instrumented-changed-lines',
    numerator: { quantity: covered, unit: 'line' },
    denominator: { quantity: instrumented, unit: 'line' },
    missingness: {
      ids: [],
      count: partial && Number.isFinite(eligible) ? eligible - instrumented : 0,
      reason: partial ? 'partial-instrumentation' : null,
    },
    value: covered / instrumented,
  })
}

export function partitionCoverage(input = {}) {
  const classified = classifyCoverage(input)
  const shares = behavioralShares(classified.behavioral)
  const partitioned = partitionCells(input.requirementCells, input.executedChecks, input.cutoffAt)
  const context = metricContext(input)
  return {
    behavioral: shares,
    planExecution: classified.planExecution,
    changedCode: classified.changedCode,
    instrumentation: classified.instrumentation,
    metrics: [
      inventoryMetric(context, 'behavioral-plan-coverage', partitioned.coveredIds, partitioned.allIds, partitioned.unknownIds, shares.confirmedShare),
      inventoryMetric(context, 'applicable-execution-coverage', partitioned.executedIds, partitioned.allIds, partitioned.unknownIds, partitioned.allIds.length === 0 ? null : partitioned.executedIds.length / partitioned.allIds.length),
      inventoryMetric(context, 'applicable-pass-coverage', partitioned.passedIds, partitioned.allIds, partitioned.unknownIds, partitioned.allIds.length === 0 ? null : partitioned.passedIds.length / partitioned.allIds.length),
      changedCodeMetric(context, classified),
    ],
  }
}
