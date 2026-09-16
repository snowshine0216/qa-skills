import { escapeHtml } from './escape.mjs'
import {
  acquisitionOf, displayCount, displayValue, metricLabel, presentMetrics,
} from './metrics/presentation.mjs'

const cell = (label, value, attr) =>
  `<td data-label="${escapeHtml(label)}"${attr ? ` ${attr}` : ''}>${escapeHtml(value)}</td>`

const metricRow = (metric) => {
  const value = displayValue(metric)
  const acquisition = acquisitionOf(metric)
  return `<tr data-metric-row data-metric-status="${escapeHtml(metric.status ?? 'unknown')}" data-acquisition-status="${escapeHtml(acquisition.status)}" data-measurement-kind="${escapeHtml(metric.measurementKind ?? '')}">
    <td data-label="Metric"><button type="button" data-metric-id="${escapeHtml(metric.metricId)}">${escapeHtml(metricLabel(metric))}</button></td>
    ${cell('Status', metric.status ?? 'unknown')}
    <td data-label="Value" data-metric-value="${escapeHtml(value)}">${escapeHtml(value)}</td>
    ${cell('Unit', metric.unit ?? '—')}
    ${cell('Eligibility', metric.eligibility ?? '—')}
    ${cell('Reason', metric.reason ?? '—')}
    ${cell('Acquisition', acquisition.status, `data-acquisition-status="${escapeHtml(acquisition.status)}"`)}
    ${cell('Next', acquisition.nextAction, `data-next-action="${escapeHtml(acquisition.nextAction)}"`)}
    ${cell('Numerator', displayCount(metric.numeratorCount), 'class="n"')}
    ${cell('Denominator', displayCount(metric.denominatorCount), 'class="n"')}
    ${cell('Scope', metric.scopeDigest ?? '—', metric.scopeDigest ? `data-scope-digest="${escapeHtml(metric.scopeDigest)}"` : '')}
  </tr>`
}

const factRow = (fact) => {
  const value = displayValue(fact)
  return `<tr data-inventory-fact="${escapeHtml(fact.factId ?? 'captured-pr-sum')}" data-measurement-kind="${escapeHtml(fact.measurementKind ?? 'captured-pr-sum')}">
    <td data-label="Fact">${escapeHtml(metricLabel(fact))}</td>
    ${cell('Status', fact.status ?? 'unknown')}
    <td data-label="Value" data-metric-value="${escapeHtml(value)}">${escapeHtml(value)}</td>
    ${cell('Unit', fact.unit ?? '—')}
    ${cell('Eligibility', 'inventory-fact')}
    ${cell('Reason', fact.reason ?? 'Named Feature/PR inventory fact, not canonical delivery.')}
    ${cell('Acquisition', '—')}
    ${cell('Next', '—')}
    ${cell('Numerator', displayCount(fact.numeratorCount), 'class="n"')}
    ${cell('Denominator', displayCount(fact.denominatorCount), 'class="n"')}
    ${cell('Scope', '—')}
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

const tableHead = () => `
  <thead>
    <tr>
      <th>Metric</th><th>Status</th><th>Value</th><th>Unit</th><th>Eligibility</th>
      <th>Reason</th><th>Acquisition</th><th>Next</th><th>Numerator</th><th>Denominator</th><th>Scope</th>
    </tr>
  </thead>`

export function renderMetrics(metrics, options) {
  if (!Array.isArray(metrics)) return ''
  const presented = presentMetrics(metrics, options)
  return `
    <section class="block" data-metrics>
      <h2>${escapeHtml(metricsHeading(options))}</h2>
      <p class="caption">Value is withheld or unknown when the rate cannot be computed; that is not a zero. Click a metric for numerator and denominator members. Acquisition readiness is independent of the computed status.</p>
      <div data-metrics-scroll>
      <table class="mix">
        ${tableHead()}
        <tbody>${presented.rows.map(metricRow).join('')}${presented.inventoryFacts.map(factRow).join('')}</tbody>
      </table>
      </div>
    </section>
  `
}
