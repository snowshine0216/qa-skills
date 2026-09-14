import { escapeHtml } from './escape.mjs'

const METRIC_LABELS = Object.freeze({
  'changes-with-observed-escapes': 'Accepted escape-linked Features',
  'delivered-code-churn': 'Captured Feature-linked PR churn',
})

const metricLabel = (metric) => metric.metricId === 'delivered-code-churn'
  ? (metric.measurementKind === 'eligible-delivered-delta' ? 'Eligible delivered code churn' : METRIC_LABELS[metric.metricId])
  : (METRIC_LABELS[metric.metricId] ?? metric.metricId)

const displayValue = (metric) => {
  if (metric.status === 'withheld' || metric.status === 'unknown') return metric.status
  if (metric.value == null) return metric.status ?? 'unknown'
  return String(metric.value)
}

const displayCount = (value) => (value == null ? '—' : String(value))

const metricRow = (metric) => {
  const value = displayValue(metric)
  return `<tr>
    <td><button type="button" data-metric-id="${escapeHtml(metric.metricId)}">${escapeHtml(metricLabel(metric))}</button></td>
    <td>${escapeHtml(metric.status ?? 'unknown')}</td>
    <td data-metric-value="${escapeHtml(value)}">${escapeHtml(value)}</td>
    <td>${escapeHtml(metric.unit ?? '—')}</td>
    <td>${escapeHtml(metric.eligibility ?? '—')}</td>
    <td>${escapeHtml(metric.reason ?? '—')}</td>
    <td class="n">${escapeHtml(displayCount(metric.numeratorCount))}</td>
    <td class="n">${escapeHtml(displayCount(metric.denominatorCount))}</td>
  </tr>`
}

const cohortOf = (options) => options?.cohort ?? options?.features ?? null

const cohortRelease = (cohort, options) => options?.featureRelease ?? cohort.release

const cohortCount = (cohort, release) => {
  if (Object.hasOwn(cohort, 'featureCount')) return cohort.featureCount
  const rows = Array.isArray(cohort.rows) ? cohort.rows : []
  const matched = rows.filter((row) => row.release === release)
  return matched.length > 0 ? matched.length : rows.length
}

const capturedDiffsOf = (cohort, release) => {
  if (!Number.isFinite(cohort.capturedDiffs)) return null
  const rows = Array.isArray(cohort.rows) ? cohort.rows : []
  const matched = rows.filter((row) => row.release === release)
  if (matched.length === 0) return cohort.capturedDiffs
  return matched.filter((row) => Number.isFinite(row.churnLoc)).length
}

const metricsHeading = (options) => {
  const cohort = cohortOf(options)
  const release = cohort == null ? null : cohortRelease(cohort, options)
  if (!release) return 'Metrics'
  const n = cohortCount(cohort, release)
  if (!Number.isFinite(n)) return `Metrics — Jira Release ${release} · census unavailable`
  const captured = capturedDiffsOf(cohort, release)
  if (captured == null) return `Metrics — Jira Release ${release} · ${n} features`
  return `Metrics — Jira Release ${release} · ${n} features · ${captured}/${n} features with diffs`
}

export function renderMetrics(metrics, options) {
  if (!Array.isArray(metrics)) return ''
  return `
    <section class="block" data-metrics>
      <h2>${escapeHtml(metricsHeading(options))}</h2>
      <p class="caption">Value is withheld or unknown when the rate cannot be computed; that is not a zero. Click a metric for numerator and denominator members.</p>
      <table class="mix">
        <thead>
          <tr>
            <th>Metric</th>
            <th>Status</th>
            <th>Value</th>
            <th>Unit</th>
            <th>Eligibility</th>
            <th>Reason</th>
            <th>Numerator</th>
            <th>Denominator</th>
          </tr>
        </thead>
        <tbody>${metrics.map(metricRow).join('')}</tbody>
      </table>
    </section>
  `
}
