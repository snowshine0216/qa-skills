const METRIC_LABELS = Object.freeze({
  'changes-with-observed-escapes': 'Accepted escape-linked Features',
})

export function nextActionText(value) {
  if (value == null || value === '') return '—'
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

export function metricLabel(metric) {
  if (metric.measurementKind === 'captured-pr-sum') return 'Captured Feature-linked PR churn'
  if (metric.metricId === 'delivered-code-churn') return 'Eligible delivered code churn'
  return METRIC_LABELS[metric.metricId] ?? metric.metricId ?? metric.factId ?? 'Inventory fact'
}

export function displayValue(metric) {
  if (metric.status === 'withheld' || metric.status === 'unknown' || metric.status === 'deferred') {
    return metric.status
  }
  if (metric.value == null) return metric.status ?? 'unknown'
  return String(metric.value)
}

export function displayCount(value) {
  return value == null ? '—' : String(value)
}

export function acquisitionOf(metric = {}) {
  const readiness = metric.readiness ?? {}
  return {
    status: readiness.status ?? '—',
    reason: readiness.reason ?? null,
    nextAction: nextActionText(readiness.nextAction),
  }
}

export function presentMetrics(metrics, options = {}) {
  return {
    rows: Array.isArray(metrics) ? metrics : [],
    inventoryFacts: Array.isArray(options.inventoryFacts) ? options.inventoryFacts : [],
  }
}
