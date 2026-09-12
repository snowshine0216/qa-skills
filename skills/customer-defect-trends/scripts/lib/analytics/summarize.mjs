const countOf = (part) => {
  if (part == null) return null
  if (Number.isFinite(part.count)) return part.count
  if (Number.isFinite(part.quantity)) return part.quantity
  return null
}

export function summarizeMetrics(metrics) {
  return (metrics ?? []).map((metric) => ({
    metricId: metric.metricId,
    status: metric.status,
    value: metric.value,
    reason: metric.reason,
    numeratorCount: countOf(metric.numerator),
    denominatorCount: countOf(metric.denominator),
    window: metric.window ? { ...metric.window } : null,
    eligibility: metric.eligibility ?? null,
    unit: metric.unit ?? null,
    definitionVersion: metric.definitionVersion ?? null,
    measurementKind: metric.measurementKind ?? null,
  }))
}

export function summarizeOverlapForExport(overlap) {
  return {
    tCount: overlap?.tCount ?? 0,
    cCount: overlap?.cCount ?? 0,
    oCount: overlap?.oCount ?? 0,
    unionCount: overlap?.unionCount ?? 0,
  }
}

export function exportOverlap(overlap) {
  return summarizeOverlapForExport(overlap)
}
