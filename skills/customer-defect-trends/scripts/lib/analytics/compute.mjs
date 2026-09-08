import { splitCensusForWindow } from './cohorts.mjs'
import { partitionCoverage } from './coverage.mjs'
import { joinDefectFamilies, partitionFamilies } from './families.mjs'
import { buildValidationMatrix } from './matrix.mjs'
import { buildOutcomeMetrics } from './outcomes.mjs'
import { buildRatioMetrics, summarizeOverlap } from './ratios.mjs'
import { reconcileSurfaceMemberships } from './surfaces.mjs'
import { measureLateChangeShare } from '../delivery/diff.mjs'
import { assembleDriverAnalytics } from '../investigation/assemble.mjs'
import { assemblePrevention } from '../prevention/assemble.mjs'
import { extractMemberships, placeholderCensus, stampMetric } from './assemble.mjs'

function windowOf(input) {
  const asOf = input.asOf ?? input.window?.asOf ?? input.census?.window?.asOf ?? null
  const windowDays = input.windowDays ?? input.window?.days ?? input.census?.window?.days ?? 90
  return {
    asOf,
    windowDays,
    cutoffAt: input.cutoffAt ?? asOf,
    window: { days: windowDays, asOf, mature: true },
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

export function computeAnalytics(input = {}) {
  const snapshotId = input.snapshotId ?? null
  const sourceDigests = { ...(input.sourceDigests ?? {}) }
  const timing = windowOf(input)
  const { census, censusAbsent, censusForWrite } = resolveCensus(input, snapshotId, sourceDigests)
  const stamp = (metric) => stampMetric(metric, { snapshotId, sourceDigests, censusAbsent })
  const families = joinDefectFamilies(Array.isArray(input.findings) ? input.findings : [])
  const parts = partitionFamilies(families, { cutoffAt: timing.cutoffAt })
  const extras = optionalLayers(input, snapshotId, sourceDigests, timing)
  const packed = extractMemberships([
    splitCensusForWindow({ census, windowDays: timing.windowDays, asOf: timing.asOf }).volumeMetric,
    ...buildRatioMetrics({
      ...parts, snapshotId, sourceDigests, window: timing.window, cohortId: census.cohortId,
    }),
    ...buildOutcomeMetrics({
      census,
      families,
      snapshotId,
      asOf: timing.asOf,
      windowDays: timing.windowDays,
      window: timing.window,
      sourceDigests,
      exposure: input.exposure,
      proofCoverage: input.proofCoverage,
    }),
    ...extras.coverageMetrics,
    ...(extras.matrix ? [extras.matrix.revalidationMetric] : []),
    ...(extras.lateMetric ? [extras.lateMetric] : []),
  ].map(stamp))
  const driver = assembleDriverAnalytics(input, timing)
  const prevention = assemblePrevention(input)
  return {
    metrics: packed.metrics,
    families,
    matrix: extras.matrix,
    memberships: packed.memberships,
    overlap: summarizeOverlap(parts),
    surfaces: reconcileSurfaceMemberships({ families, changes: census.changes }),
    contrasts: driver.contrasts,
    findings: driver.findings,
    investigation: driver.investigation,
    census: censusForWrite,
    ...(prevention ? { prevention } : {}),
  }
}
