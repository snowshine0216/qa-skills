const idsOf = (part) => Array.isArray(part?.ids) ? [...part.ids].sort() : []

const receiptChurn = (receipts) => receipts.reduce((total, receipt) => {
  if (receipt?.capture?.status !== 'captured') return total
  const additions = Number(receipt.capture.additions) || 0
  const deletions = Number(receipt.capture.deletions) || 0
  return {
    additions: total.additions + additions,
    deletions: total.deletions + deletions,
    churn: total.churn + additions + deletions,
    receiptCount: total.receiptCount + 1,
  }
}, { additions: 0, deletions: 0, churn: 0, receiptCount: 0 })

const metricRows = (metrics) => [...(metrics ?? [])]
  .map((metric) => ({
    metricId: metric.metricId,
    status: metric.status,
    value: metric.value,
    unit: metric.unit,
    reason: metric.reason,
    measurementKind: metric.measurementKind ?? null,
    numeratorIds: idsOf(metric.numerator),
    denominatorIds: idsOf(metric.denominator),
  }))
  .sort((left, right) => left.metricId.localeCompare(right.metricId))

export function buildMetricReconciliation({ release, metrics, prEvidence } = {}) {
  return {
    schemaVersion: 'customer-defect-trends-metric-reconciliation/v1',
    release: release ?? null,
    capturedPrChurn: receiptChurn(prEvidence ?? []),
    receipts: [...(prEvidence ?? [])].map((receipt) => ({
      pr: `${receipt.pr?.owner}/${receipt.pr?.repo}#${receipt.pr?.number}`,
      captureStatus: receipt.capture?.status ?? 'unknown',
      revisionStatus: receipt.revisions?.status ?? 'unknown',
      completenessStatus: receipt.completeness?.status ?? 'unknown',
      role: receipt.role?.role ?? 'unknown',
      predecessorStatus: receipt.predecessor?.status ?? 'unknown',
    })).sort((left, right) => left.pr.localeCompare(right.pr)),
    metrics: metricRows(metrics),
  }
}
