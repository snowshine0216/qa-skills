import { splitCensusForWindow } from './cohorts.mjs'
import { partitionCoverage } from './coverage.mjs'
import { joinDefectFamilies, partitionFamilies } from './families.mjs'
import { buildValidationMatrix } from './matrix.mjs'
import { buildMetricRecord, withholdMetric } from './metric.mjs'
import { measureMajorityChurn } from './churnMajority.mjs'
import { buildOutcomeMetrics } from './outcomes.mjs'
import { buildRatioMetrics, summarizeOverlap } from './ratios.mjs'
import { reconcileSurfaceMemberships } from './surfaces.mjs'
import { measureLateChangeShare } from '../delivery/diff.mjs'
import { buildDeliveryChurnMetrics } from './deliveryChurn.mjs'
import { buildExecutionMetrics } from './executionMetrics.mjs'
import { assembleDriverAnalytics } from '../investigation/assemble.mjs'
import { assemblePrevention } from '../prevention/assemble.mjs'
import { completeMetricSet, extractMemberships, placeholderCensus, stampMetric } from './assemble.mjs'
import { buildHypothesisInputs } from './hypothesisInputs.mjs'
import { buildHypothesisTables } from './hypothesisTables.mjs'

function windowOf(input) {
  const asOf = input.asOf ?? input.window?.asOf ?? input.census?.window?.asOf ?? null
  const windowDays = input.windowDays ?? input.window?.days ?? input.census?.window?.days ?? 90
  const mature = input.window?.mature
  return {
    asOf,
    windowDays,
    cutoffAt: input.cutoffAt ?? asOf,
    window: mature == null ? { days: windowDays, asOf } : { days: windowDays, asOf, mature },
  }
}

function resolveCensus(input, snapshotId, sourceDigests) {
  if (input.census != null) {
    return { census: input.census, censusAbsent: false, censusForWrite: input.census }
  }
  return {
    census: placeholderCensus(snapshotId, sourceDigests),
    censusAbsent: true,
    censusForWrite: undefined,
  }
}

function capturedPrContext(input, snapshotId, sourceDigests) {
  const capturedIds = input.churnFeatures
    .filter((row) => Number.isFinite(row?.loc))
    .map((row) => row.key)
    .filter(Boolean)
    .sort()
  const allIds = input.churnFeatures.map((row) => row.key).filter(Boolean).sort()
  const missingIds = allIds.filter((key) => !capturedIds.includes(key))
  return {
    snapshotId,
    sourceDigests,
    cohortId: input.cohortId ?? null,
    bundleRevision: input.bundleRevision ?? null,
    unit: 'loc',
    measurementKind: 'captured-pr-sum',
    numerator: { ids: capturedIds, count: capturedIds.length },
    denominator: { ids: allIds, count: allIds.length },
    missingness: {
      ids: missingIds,
      count: missingIds.length,
      reason: missingIds.length ? 'diff-not-captured' : null,
    },
  }
}

function capturedPrRecord(input, snapshotId, sourceDigests, metricId) {
  const measured = measureMajorityChurn(input.churnFeatures)
  const context = capturedPrContext(input, snapshotId, sourceDigests)
  if (measured.majority) {
    return buildMetricRecord({ ...context, metricId, status: 'computed', value: measured.loc, reason: null })
  }
  return withholdMetric({ ...context, metricId, reason: 'minority-prs-captured' })
}

function capturedPrInventoryFacts(input, snapshotId, sourceDigests) {
  if (!Array.isArray(input.churnFeatures)) return []
  const record = capturedPrRecord(input, snapshotId, sourceDigests, 'captured-pr-sum')
  return [{ ...record, factId: 'captured-pr-sum', metricId: null }]
}

function deliveredChurnMetrics(input, snapshotId, sourceDigests) {
  if (!Array.isArray(input.churnFeatures) || input.deliveryChurn) return []
  return [capturedPrRecord(input, snapshotId, sourceDigests, 'delivered-code-churn')]
}

function optionalLayers(input, snapshotId, sourceDigests, timing) {
  const coverageMetrics = input.coverage
    ? partitionCoverage({
      ...input.coverage,
      snapshotId,
      sourceDigests,
      cutoffAt: input.coverage.cutoffAt ?? timing.cutoffAt,
      window: input.coverage.window ?? timing.window,
    }).metrics
    : []
  const matrix = Array.isArray(input.matrixCells)
    ? buildValidationMatrix({ cells: input.matrixCells, snapshotId, sourceDigests })
    : null
  const lateMetric = input.lateChangesInput
    ? measureLateChangeShare({ ...input.lateChangesInput, snapshotId, sourceDigests })
    : null
  return { coverageMetrics, matrix, lateMetric }
}

function hypothesisInputsOf(input, timing) {
  if (input.hypothesisId == null && input.comparisonPolicy == null) return null
  return buildHypothesisInputs({
    ...input,
    units: input.eligibility?.units ?? input.units,
    factors: input.eligibility?.factors ?? input.factors,
    windowDays: timing.windowDays,
    asOf: timing.asOf,
    cutoffAt: timing.cutoffAt,
    proofCoverage: input.proofCoverage ?? input.eligibility?.proofCoverage,
    scope: input.eligibility?.scope ?? input.scope,
  })
}

function hypothesisTablesOf(input, timing) {
  if (input.sources == null && input.comparisonPolicy?.hypothesisIds == null) return null
  return buildHypothesisTables({
    ...input,
    units: input.eligibility?.units ?? input.units,
    windowDays: timing.windowDays,
    asOf: timing.asOf,
    cutoffAt: timing.cutoffAt,
    proofCoverage: input.proofCoverage ?? input.eligibility?.proofCoverage,
    scope: input.eligibility?.scope ?? input.scope,
  })
}

function metricLayers(input, snapshotId, sourceDigests, timing, census, families, parts, extras) {
  return [
    splitCensusForWindow({ census, windowDays: timing.windowDays, asOf: timing.asOf }).volumeMetric,
    ...buildRatioMetrics({
      ...parts, snapshotId, sourceDigests, window: timing.window, cohortId: census.cohortId,
      eligibility: input.ratioEligibility, tScope: input.tScope, cScope: input.cScope,
    }),
    ...buildOutcomeMetrics({
      census, families, snapshotId, asOf: timing.asOf, windowDays: timing.windowDays,
      window: timing.window, sourceDigests, exposure: input.exposure, proofCoverage: input.proofCoverage,
    }),
    ...extras.coverageMetrics,
    ...(extras.matrix ? [extras.matrix.revalidationMetric] : []),
    ...(extras.lateMetric ? [extras.lateMetric] : []),
    ...buildExecutionMetrics({ ...input.execution, snapshotId, sourceDigests, cohortId: input.cohortId ?? null }),
    ...buildDeliveryChurnMetrics({ ...input, snapshotId, sourceDigests, cohortId: input.cohortId ?? null, bundleRevision: input.bundleRevision ?? null }),
    ...deliveredChurnMetrics(input, snapshotId, sourceDigests),
  ]
}

export function computeAnalytics(input = {}) {
  const snapshotId = input.snapshotId ?? null
  const sourceDigests = { ...(input.sourceDigests ?? {}) }
  const timing = windowOf(input)
  const { census, censusAbsent, censusForWrite } = resolveCensus(input, snapshotId, sourceDigests)
  const stamp = (metric) => stampMetric(metric, { snapshotId, sourceDigests, censusAbsent })
  const families = joinDefectFamilies(Array.isArray(input.findings) ? input.findings : [])
  const parts = partitionFamilies(families, { cutoffAt: timing.cutoffAt })
  const extras = optionalLayers(input, snapshotId, sourceDigests, timing)
  const packed = extractMemberships(completeMetricSet(
    metricLayers(input, snapshotId, sourceDigests, timing, census, families, parts, extras),
    { snapshotId, sourceDigests },
  ).map(stamp))
  const driver = assembleDriverAnalytics(input, timing)
  const prevention = assemblePrevention(input)
  const hypothesisInputs = hypothesisInputsOf(input, timing)
  const hypothesisTables = hypothesisTablesOf(input, timing)
  return {
    metrics: packed.metrics,
    families,
    matrix: extras.matrix,
    memberships: packed.memberships,
    inventoryFacts: capturedPrInventoryFacts(input, snapshotId, sourceDigests),
    overlap: summarizeOverlap(parts),
    surfaces: reconcileSurfaceMemberships({ families, changes: census.changes }),
    contrasts: driver.contrasts,
    findings: driver.findings,
    investigation: driver.investigation,
    census: censusForWrite,
    ...(hypothesisInputs ? { hypothesisInputs } : {}),
    ...(hypothesisTables ? { hypothesisTables } : {}),
    ...(prevention ? { prevention } : {}),
  }
}
