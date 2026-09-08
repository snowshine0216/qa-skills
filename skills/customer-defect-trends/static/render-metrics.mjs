import { escapeHtml } from './escape.mjs'

const displayValue = (metric) => {
  if (metric.status === 'withheld' || metric.status === 'unknown') return metric.status
  if (metric.value == null) return metric.status ?? 'unknown'
  return String(metric.value)
}

const displayCount = (value) => (value == null ? '—' : String(value))

const metricRow = (metric) => {
  const value = displayValue(metric)
  return `<tr>
    <td><button type="button" data-metric-id="${escapeHtml(metric.metricId)}">${escapeHtml(metric.metricId)}</button></td>
    <td>${escapeHtml(metric.status ?? 'unknown')}</td>
    <td data-metric-value="${escapeHtml(value)}">${escapeHtml(value)}</td>
    <td>${escapeHtml(metric.reason ?? '—')}</td>
    <td class="n">${escapeHtml(displayCount(metric.numeratorCount))}</td>
    <td class="n">${escapeHtml(displayCount(metric.denominatorCount))}</td>
  </tr>`
}

export function renderMetrics(metrics) {
  if (!Array.isArray(metrics)) return ''
  return `
    <section class="block" data-metrics>
      <h2>Metrics</h2>
      <p class="caption">Value is withheld or unknown when the rate cannot be computed; that is not a zero. Click a metric for numerator and denominator members.</p>
      <table class="mix">
        <thead>
          <tr>
            <th>Metric</th>
            <th>Status</th>
            <th>Value</th>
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
