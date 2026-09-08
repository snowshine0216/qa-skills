import { buildMetricRecord, withholdMetric } from '../analytics/metric.mjs'

const idOf = (item) => {
  if (item == null) return null
  if (typeof item === 'string' || typeof item === 'number') return String(item)
  return item.artifactId ?? item.cellId ?? item.id ?? null
}

const idsOf = (items) => (items ?? []).map(idOf).filter((id) => id != null)

const membership = (ids) => ({ ids: [...ids], count: ids.length })

const isNotApplied = (item) => item != null && typeof item === 'object' && item.notApplied === true

function missingIds({ eligibleItems, appliedIds, unknownIds }) {
  if (unknownIds != null) return [...unknownIds]
  const applied = new Set(appliedIds)
  return eligibleItems
    .filter((item) => !applied.has(idOf(item)) && !isNotApplied(item))
    .map(idOf)
    .filter((id) => id != null)
}

function shareMetric({
  metricId,
  eligibleItems,
  appliedItems,
  unknownIds,
  snapshotId,
  sourceDigests,
  window,
}) {
  const denominatorIds = idsOf(eligibleItems)
  if (denominatorIds.length === 0) {
    return withholdMetric({
      metricId,
      reason: 'no-denominator',
      snapshotId,
      sourceDigests,
      window,
      unit: 'share',
      numerator: membership([]),
      denominator: membership([]),
    })
  }
  const appliedSet = new Set(idsOf(appliedItems))
  const numeratorIds = denominatorIds.filter((id) => appliedSet.has(id))
  const missing = missingIds({ eligibleItems, appliedIds: numeratorIds, unknownIds })
  return buildMetricRecord({
    metricId,
    snapshotId: snapshotId ?? null,
    unit: 'share',
    numerator: membership(numeratorIds),
    denominator: membership(denominatorIds),
    missingness: {
      ids: missing,
      count: missing.length,
      reason: missing.length > 0 ? 'unknown' : null,
    },
    window: window ? { ...window } : null,
    sourceDigests: { ...(sourceDigests ?? {}) },
    status: 'computed',
    value: numeratorIds.length / denominatorIds.length,
    reason: null,
  })
}

export function measureAdoption({
  eligibleSubsequent,
  applied,
  unknownIds,
  snapshotId,
  sourceDigests,
  window,
} = {}) {
  return shareMetric({
    metricId: 'control-adoption',
    eligibleItems: eligibleSubsequent,
    appliedItems: applied,
    unknownIds,
    snapshotId,
    sourceDigests,
    window,
  })
}

export function measurePreventiveExecution({
  requiredCells,
  executedCells,
  snapshotId,
  sourceDigests,
  window,
} = {}) {
  return shareMetric({
    metricId: 'applicable-preventive-execution',
    eligibleItems: requiredCells,
    appliedItems: executedCells,
    snapshotId,
    sourceDigests,
    window,
  })
}
