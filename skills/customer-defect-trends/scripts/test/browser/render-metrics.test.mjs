import { describe, expect, it } from 'vitest'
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
})
