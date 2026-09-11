import { describe, expect, it } from 'vitest'
import { filterTrackedCalendarBuckets, renderRelease } from '../../../static/render-release.mjs'

const pack = {
  buckets: [
    {
      name: '26.07',
      volume: 43,
      generated: 12,
      generatedSplits: {
        escalated: { yes: 3, no: 9 },
        regression: { yes: 2, no: 10 },
      },
      leadTime: { nDone: 43, medianDays: 19, p75Days: 32 },
      regression: { count: 6, rate: 6 / 43 },
      splits: {
        escalated: {
          yes: {
            volume: 5,
            leadTime: { nDone: 5, medianDays: 16, p75Days: 28 },
            regression: { count: 2, rate: 0.4 },
          },
          no: {
            volume: 38,
            leadTime: { nDone: 38, medianDays: 20, p75Days: 34 },
            regression: { count: 4, rate: 0.1 },
          },
        },
        regression: {
          yes: { volume: 6, leadTime: { nDone: 6, medianDays: 18, p75Days: 30 } },
          no: { volume: 37, leadTime: { nDone: 37, medianDays: 21, p75Days: 35 } },
        },
      },
    },
  ],
}

const state = {
  split: 'escalated',
  chartTab: 'volume',
  releaseTypes: ['all', 'escalated', 'regression'],
  volumeMetrics: ['generated', 'fixed'],
  tooltip: null,
}

describe('renderRelease', () => {
  it('renders two calendar tabs, type chips, and volume Report-build/Release assignment marks', () => {
    const html = renderRelease('calendar', 'Calendar-shaped Defect Release', pack, state)
    expect(html).toMatch(/data-release-series="calendar"/)
    expect(html).toMatch(/role="group"/)
    expect(html).toMatch(/aria-label="Calendar-shaped charts"/)
    expect(html).toMatch(/data-chart-tab="volume"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/data-chart-tab="lead"[^>]*aria-pressed="false"/)
    expect(html).not.toMatch(/data-chart-tab="regression"/)
    expect(html).toMatch(/data-release-type="all"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/data-release-type="escalated"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/data-release-type="regression"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/data-volume-metric="generated"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/data-volume-metric="fixed"[^>]*aria-pressed="true"/)
    expect(html).toMatch(/>Report-build</)
    expect(html).toMatch(/>Release assignment</)
    expect(html).toMatch(/>Volume</)
    expect(html).toMatch(/>Fix lead time</)
    expect(html).toMatch(/data-trend/)
    expect(html).toMatch(/Volume — chronological trend/)
    expect(html).toMatch(/report-build calendar versus Defect Release assignment/)
    expect(html).toMatch(/neither series is introduction, deployment, or proven fix/)
    expect(html).toMatch(/Features released share that count scale/)
    expect(html).toMatch(/code churn uses a separate LOC axis/)
    expect(html).toMatch(/data-chart="volume"/)
    expect(html).toMatch(/data-kind="generated"[^>]*data-type="all"/)
    expect(html).toMatch(/data-kind="volume"[^>]*data-type="all"/)
    expect(html).toMatch(/report-build 12 · assignment 43/)
    expect(html).not.toMatch(/Generated versus Fixed/)
    expect(html).not.toMatch(/gen 12 · fixed 43/)
    expect(html).not.toMatch(/data-chart="leadTime"/)
    expect(html).not.toMatch(/data-chart="regression"/)
    expect(html).not.toMatch(/release-grid/)
    expect(html).not.toMatch(/Standing Defect Release/)
    expect(html).not.toMatch(/\sstyle=/)
  })

  it('switches trend title and detail chart with the selected tab', () => {
    const html = renderRelease('calendar', 'Calendar-shaped Defect Release', pack, {
      ...state,
      chartTab: 'lead',
    })
    expect(html).toMatch(/Fix lead time — chronological trend/)
    expect(html).toMatch(/data-chart="leadTime"/)
    expect(html).not.toMatch(/data-chart="volume"/)
    expect(html).not.toMatch(/data-volume-metric/)
    expect(html).toMatch(/data-kind="leadTime"[^>]*data-type="all"/)
    expect(html).toMatch(/19\.0 \/ 32\.0/)
    expect(html).toMatch(/16\.0 \/ 28\.0/)
    expect(html).toMatch(/18\.0 \/ 30\.0/)
  })

  it('filters Volume and Fix lead time to tracked calendars from 25.10', () => {
    const names = ['25.09', '25.10', '25.12.01', '26.10', '26.10.01', '26.12']
    const buckets = names.map((name) => ({ ...pack.buckets[0], name }))
    expect(filterTrackedCalendarBuckets(buckets).map((bucket) => bucket.name)).toEqual([
      '25.10', '26.10',
    ])
    for (const chartTab of ['volume', 'lead']) {
      const html = renderRelease('calendar', 'Calendar-shaped Defect Release', { buckets }, {
        ...state, chartTab,
      })
      expect(html).not.toMatch(/25\.09/)
      expect(html).not.toMatch(/25\.12\.01/)
      expect(html).not.toMatch(/26\.10\.01/)
      expect(html).not.toMatch(/26\.12/)
      expect(html).toMatch(/25\.10/)
      expect(html).toMatch(/26\.10/)
    }
  })

  it('renders whole-number lead values with one decimal place', () => {
    const html = renderRelease('calendar', 'Calendar-shaped Defect Release', pack, {
      ...state, chartTab: 'lead', tooltip: { i: 0, series: 'median-all' },
    })
    expect(html).toMatch(/19\.0 \/ 32\.0/)
    expect(html).toMatch(/Median \(All\) 19\.0/)
    expect(html).not.toMatch(/Median 19d|>19 \/ 32</)
  })

  it('keeps null lead detail rows as n=0 Done for each visible type', () => {
    const emptyLead = {
      ...pack.buckets[0],
      leadTime: { nDone: 0, medianDays: null, p75Days: null },
      splits: {
        ...pack.buckets[0].splits,
        escalated: {
          yes: {
            ...pack.buckets[0].splits.escalated.yes,
            leadTime: { nDone: 0, medianDays: null, p75Days: null },
          },
          no: {
            ...pack.buckets[0].splits.escalated.no,
            leadTime: { nDone: 0, medianDays: null, p75Days: null },
          },
        },
        regression: {
          yes: { volume: 0, leadTime: { nDone: 0, medianDays: null, p75Days: null } },
          no: { volume: 0, leadTime: { nDone: 0, medianDays: null, p75Days: null } },
        },
      },
    }
    const html = renderRelease('calendar', 'Calendar-shaped Defect Release', {
      buckets: [emptyLead],
    }, { ...state, chartTab: 'lead' })
    expect(html.match(/n=0 Done/g)).toHaveLength(3)
    expect(html).not.toMatch(/lead-svg|lead-nums/)
  })

  it('hides All and Regression volume marks when only Escalated is selected', () => {
    const html = renderRelease('calendar', 'Calendar-shaped Defect Release', pack, {
      ...state,
      releaseTypes: ['escalated'],
    })
    expect(html).toMatch(/data-kind="volume"[^>]*data-type="escalated"/)
    expect(html).toMatch(/data-kind="generated"[^>]*data-type="escalated"/)
    expect(html).not.toMatch(/data-type="all"/)
    expect(html).not.toMatch(/data-type="regression"/)
    expect(html).toMatch(/report-build 3 · assignment 5/)
  })

  it('stretches every release bar and lead SVG across its available track', () => {
    const outputs = ['volume', 'lead'].map((chartTab) => (
      renderRelease('calendar', 'Calendar-shaped Defect Release', pack, {
        ...state,
        chartTab,
      })
    ))
    const plots = outputs.flatMap((html) => (
      html.match(/<svg class="(?:bar|lead)-svg"[^>]*>/g) ?? []
    ))
    expect(plots.some((plot) => plot.includes('class="bar-svg"'))).toBe(true)
    expect(plots.some((plot) => plot.includes('class="lead-svg"'))).toBe(true)
    expect(plots.every((plot) => plot.includes('preserveAspectRatio="none"'))).toBe(true)
  })
})
