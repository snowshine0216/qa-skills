import { describe, expect, it } from 'vitest'
import { METRIC_IDS } from '../../lib/analytics/schema.mjs'
import { renderMetrics } from '../../../static/render-metrics.mjs'
import { renderRca } from '../../../static/render-rca.mjs'
import { renderShell } from '../../../static/render-shell.mjs'

const metrics = [
  {
    metricId: 'test-customer-defect-ratio',
    status: 'computed',
    value: 4,
    reason: null,
    numeratorCount: 20,
    denominatorCount: 5,
  },
  {
    metricId: 'observed-escape-share',
    status: 'withheld',
    value: 0,
    reason: 'empty-union',
    numeratorCount: 0,
    denominatorCount: 0,
  },
  {
    metricId: 'change-revalidation-completeness',
    status: 'unknown',
    value: null,
    reason: 'missing-census',
    numeratorCount: null,
    denominatorCount: null,
  },
]

describe('renderMetrics', () => {
  it('renders metric id, status, counts, and withheld/unknown reasons instead of a zero value', () => {
    const html = renderMetrics(metrics)
    expect(html).toMatch(/data-metrics/)
    expect(html).toMatch(/data-metric-id="test-customer-defect-ratio"/)
    expect(html).toMatch(/data-metric-id="observed-escape-share"/)
    expect(html).toMatch(/>4</)
    expect(html).toMatch(/>20</)
    expect(html).toMatch(/>5</)
    const withheld = html.match(/data-metric-id="observed-escape-share"[\s\S]*?<\/tr>/)?.[0] ?? ''
    expect(withheld).toMatch(/withheld/)
    expect(withheld).toMatch(/empty-union/)
    expect(withheld).not.toMatch(/data-metric-value[^>]*>0</)
    const unknown = html.match(/data-metric-id="change-revalidation-completeness"[\s\S]*?<\/tr>/)?.[0] ?? ''
    expect(unknown).toMatch(/unknown/)
    expect(unknown).toMatch(/missing-census/)
    expect(unknown).not.toMatch(/data-metric-value[^>]*>0</)
  })

  it('shows a metric unit and eligibility beside a withheld value', () => {
    const html = renderMetrics([{
      metricId: 'time-to-first-observed-customer-escape',
      status: 'withheld',
      value: null,
      reason: 'unresolved-outcomes',
      unit: 'days',
      eligibility: 'not-evaluable',
      numeratorCount: 2,
      denominatorCount: 31,
    }])
    expect(html).toMatch(/<th>Unit<\/th>/)
    expect(html).toMatch(/<th>Eligibility<\/th>/)
    expect(html).toMatch(/>days<\/td>/)
    expect(html).toMatch(/>not-evaluable<\/td>/)
  })

  it('places metrics in main after rca', () => {
    const html = renderShell({
      strip: '',
      split: 'escalated',
      ranks: '',
      releases: '',
      rca: renderRca({ unlabeledRate: 0, rows: [] }, 'escalated'),
      metrics: renderMetrics(metrics),
      findings: '',
      drawer: '',
    })
    const main = html.match(/<main[\s\S]*?<\/main>/)?.[0] ?? ''
    expect(main.indexOf('data-rca')).toBeGreaterThan(-1)
    expect(main.indexOf('data-metrics')).toBeGreaterThan(main.indexOf('data-rca'))
  })

  it('keeps the generic caption when called with one argument', () => {
    const html = renderMetrics(metrics)
    expect(html).toMatch(/<h2>Metrics<\/h2>/)
    expect(html).not.toMatch(/Jira Release/)
  })

  it('specializes the heading when a Feature-release cohort is present', () => {
    const html = renderMetrics(metrics, {
      cohort: {
        release: '25.12',
        cohortId: 'jira-release-25.12',
        rows: [
          { key: 'FEAT-1', release: '25.12' },
          { key: 'FEAT-2', release: '25.12' },
        ],
        releases: ['25.12'],
      },
    })
    expect(html).toMatch(/Jira Release 25\.12/)
    expect(html).toMatch(/2 features/)
    expect(html).toMatch(/Metrics — Jira Release 25\.12 · 2 features/)
    expect(html).not.toMatch(/features with diffs/)
  })

  it('renders every METRIC_IDS row and never shows numeric 0 for withheld cells', () => {
    const rows = METRIC_IDS.map((metricId, index) => ({
      metricId,
      status: index % 3 === 0 ? 'computed' : 'withheld',
      value: index % 3 === 0 ? (index === 0 ? 0 : index) : (index % 2 === 0 ? 0 : null),
      reason: index % 3 === 0 ? null : 'missing-churn-input',
      numeratorCount: 1,
      denominatorCount: 2,
    }))
    const html = renderMetrics(rows)
    for (const metricId of METRIC_IDS) {
      expect(html).toContain(`data-metric-id="${metricId}"`)
    }
    const tableRows = html.match(/<tr>[\s\S]*?<\/tr>/g) ?? []
    const withheldRows = tableRows.filter((row) => /data-metric-id="[^"]+"/.test(row) && row.includes('>withheld<'))
    expect(withheldRows.length).toBeGreaterThan(0)
    for (const row of withheldRows) {
      expect(row).not.toMatch(/data-metric-value[^>]*>0</)
    }
  })

  it('appends k/n features with diffs when the cohort carries capturedDiffs', () => {
    const html = renderMetrics(metrics, {
      cohort: {
        release: '25.12',
        capturedDiffs: 0,
        majority: false,
        rows: [
          { key: 'FEAT-1', release: '25.12' },
          { key: 'FEAT-2', release: '25.12' },
        ],
        releases: ['25.12'],
      },
    })
    expect(html).toMatch(/Metrics — Jira Release 25\.12 · 2 features · 0\/2 features with diffs/)
  })
})
