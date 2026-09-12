import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  nearestTrendPoint, renderTrend, renderTrendTooltip, trendTooltipViewModel,
} from '../../../static/charts/trend.mjs'
import {
  TREND_H, TREND_W, niceMax, plotY, toTrendRows, trendModel,
} from '../../../static/charts/trend-model.mjs'

const TREND_CSS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../static/trend.css'),
  'utf8',
)
const RESPONSIVE_CSS = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../static/responsive.css'),
  'utf8',
)

const svgAttribute = (tag, name) => tag.match(new RegExp(`${name}="([^"]+)"`))?.[1]

const ALL_CONTROLS = {
  types: ['all', 'escalated', 'regression'],
  volumeMetrics: ['generated', 'fixed'],
}

const buckets = [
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
          regression: { count: 4, rate: 4 / 38 },
        },
      },
      regression: {
        yes: { volume: 6, leadTime: { nDone: 6, medianDays: 18, p75Days: 30 } },
        no: { volume: 37, leadTime: { nDone: 37, medianDays: 21, p75Days: 35 } },
      },
    },
  },
  {
    name: '26.08',
    volume: 10,
    generated: 4,
    generatedSplits: {
      escalated: { yes: 1, no: 3 },
      regression: { yes: 0, no: 4 },
    },
    leadTime: { nDone: 8, medianDays: 12, p75Days: 18 },
    regression: { count: 1, rate: 0.1 },
    splits: {
      escalated: {
        yes: {
          volume: 2,
          leadTime: { nDone: 0, medianDays: null, p75Days: null },
          regression: { count: 1, rate: 0.5 },
        },
        no: {
          volume: 8,
          leadTime: { nDone: 8, medianDays: 12, p75Days: 18 },
          regression: { count: 0, rate: 0 },
        },
      },
      regression: {
        yes: { volume: 1, leadTime: { nDone: 0, medianDays: null, p75Days: null } },
        no: { volume: 9, leadTime: { nDone: 8, medianDays: 12, p75Days: 18 } },
      },
    },
  },
]

describe('trend height', () => {
  it('caps the plot at 168px', () => {
    expect(TREND_H).toBe(168)
    const rule = TREND_CSS.match(/\.trend\s*\{[^}]*\}/)?.[0]
    expect(rule).toMatch(/max-height:\s*168px/)
    expect(rule).not.toMatch(/height:\s*auto/)
  })

  it('uses a contained 1040px horizontal scroller on small screens', () => {
    const mobile = RESPONSIVE_CSS.slice(RESPONSIVE_CSS.indexOf('@media (max-width: 620px)'))
    expect(mobile).toMatch(/\[data-trend-scroll\]\s*\{[^}]*overflow-x:\s*auto[^}]*max-width:\s*100%/)
    expect(mobile).toMatch(/\[data-trend-scroll\]\s+\.trend\s*\{[^}]*width:\s*1040px[^}]*min-width:\s*1040px/)
    expect(mobile).toMatch(/\[data-trend-scroll\]\s*\{[^}]*-webkit-overflow-scrolling:\s*touch/)
  })
})

describe('toTrendRows', () => {
  it('maps All / Escalated / Regression volume, generated, and lead fields', () => {
    expect(toTrendRows(buckets)).toEqual([
      {
        name: '26.07',
        n: 43,
        generatedAll: 12,
        generatedEsc: 3,
        generatedReg: 2,
        volumeAll: 43,
        volumeEsc: 5,
        volumeReg: 6,
        medAll: 19,
        p75All: 32,
        medEsc: 16,
        p75Esc: 28,
        medReg: 18,
        p75Reg: 30,
        featuresReleased: 0,
        churnLoc: null,
      },
      {
        name: '26.08',
        n: 10,
        generatedAll: 4,
        generatedEsc: 1,
        generatedReg: 0,
        volumeAll: 10,
        volumeEsc: 2,
        volumeReg: 1,
        medAll: 12,
        p75All: 18,
        medEsc: null,
        p75Esc: null,
        medReg: null,
        p75Reg: null,
        featuresReleased: 0,
        churnLoc: null,
      },
    ])
  })

  it('defaults missing generatedSplits and lead sides to zero or null', () => {
    const rows = toTrendRows([{ name: '26.09', volume: 7 }])
    expect(rows[0]).toMatchObject({
      generatedAll: 0,
      generatedEsc: 0,
      generatedReg: 0,
      volumeAll: 7,
      volumeEsc: 0,
      volumeReg: 0,
      medAll: null,
      p75All: null,
      medEsc: null,
      p75Esc: null,
      featuresReleased: 0,
      churnLoc: null,
    })
  })

  it('copies calendar delivery overlays including null churn', () => {
    const rows = toTrendRows([
      { name: '25.12', volume: 4, featuresReleased: 18, churnLoc: 1234 },
      { name: '26.01', volume: 2, featuresReleased: 0, churnLoc: null },
    ])
    expect(rows[0]).toMatchObject({ featuresReleased: 18, churnLoc: 1234 })
    expect(rows[1]).toMatchObject({ featuresReleased: 0, churnLoc: null })
  })
})

describe('trendModel', () => {
  it('builds one volume series per visible type × metric and ignores the page split', () => {
    const rows = toTrendRows(buckets)
    const model = trendModel(rows, 'volume', ALL_CONTROLS)
    expect(model.title).toBe('Volume — chronological trend')
    expect(model.yLabel).toBe('Tickets')
    expect(model.series.map((item) => item.key)).toEqual([
      'generated-all',
      'fixed-all',
      'generated-escalated',
      'fixed-escalated',
      'generated-regression',
      'fixed-regression',
      'features-released',
    ])
    expect(model.series.find((item) => item.key === 'generated-all').values).toEqual([12, 4])
    expect(model.series.find((item) => item.key === 'fixed-all').values).toEqual([43, 10])
    expect(model.series.find((item) => item.key === 'fixed-escalated').values).toEqual([5, 2])
    expect(model.series.find((item) => item.key === 'generated-all').dashed).toBe(false)
    expect(model.series.find((item) => item.key === 'fixed-all').dashed).toBe(true)
    expect(model.series.find((item) => item.key === 'generated-all').tone).toBe('ink')
    expect(model.series.find((item) => item.key === 'generated-escalated').tone).toBe('yes')
    expect(model.series.find((item) => item.key === 'generated-regression').tone).toBe('reg')
  })

  it('sets the shared count-scale maximum from the visible ticket values', () => {
    const model = trendModel(toTrendRows(buckets), 'volume', ALL_CONTROLS)
    expect(model.axes).toEqual([
      { key: 'count', side: 'left', label: 'Tickets', max: niceMax(43) },
    ])
    expect(model.axes).toHaveLength(1)
    expect(model.series.every((item) => item.axis === 'count')).toBe(true)
    expect(model.series.find((item) => item.key === 'generated-all').label).toBe('Report-build (All)')
    expect(model.series.find((item) => item.key === 'fixed-all').label).toBe('Release assignment (All)')
    expect(model.axes[0].max).toBe(50)
    expect(model.axes[0].max).not.toBe(150)
  })

  it('uses a visible-value axis when only one volume metric is visible', () => {
    const model = trendModel(toTrendRows(buckets), 'volume', {
      types: ['all'],
      volumeMetrics: ['generated'],
    })
    expect(model.series.map((item) => item.key)).toEqual([
      'generated-all',
      'features-released',
    ])
    expect(model.axes).toEqual([
      { key: 'generated', side: 'left', label: 'Report-build', max: niceMax(12) },
    ])
    expect(model.series.find((item) => item.key === 'features-released').axis).toBe('generated')
  })

  it('plots median and p75 for every visible lead type without a regression tab', () => {
    const rows = toTrendRows(buckets)
    const model = trendModel(rows, 'lead', ALL_CONTROLS)
    expect(model.title).toBe('Fix lead time — chronological trend')
    expect(model.series.map((item) => item.key)).toEqual([
      'median-all',
      'p75-all',
      'median-escalated',
      'p75-escalated',
      'median-regression',
      'p75-regression',
    ])
    expect(model.series.find((item) => item.key === 'median-all').values).toEqual([19, 12])
    expect(model.series.find((item) => item.key === 'p75-all').values).toEqual([32, 18])
    expect(model.series.find((item) => item.key === 'median-escalated').values).toEqual([16, null])
    expect(model.series.every((item) => item.dotsOnly !== true)).toBe(true)
    expect(model.axes).toEqual([
      { key: 'lead', side: 'left', label: 'Days', max: 150, formatTick: expect.any(Function) },
    ])
    expect(trendModel(rows, 'regression', ALL_CONTROLS).title).toBe('Volume — chronological trend')
  })

  it('plots features-released on the shared count axis', () => {
    const model = trendModel(toTrendRows(buckets), 'volume', ALL_CONTROLS)
    const overlay = model.series.find((item) => item.key === 'features-released')
    expect(overlay).toMatchObject({
      key: 'features-released',
      label: 'Features released',
      axis: 'count',
      values: [0, 0],
    })
    expect(model.series.filter((item) => item.key !== 'code-churn').every((item) => item.axis === 'count'))
      .toBe(true)
    expect(model.axes.filter((axis) => axis.key === 'count')).toHaveLength(1)
    expect(model.axes[0].max).toBe(50)
  })

  it('adds a right-hand churn axis when any row has non-null churn', () => {
    const rows = toTrendRows(buckets).map((row, index) => ({
      ...row,
      featuresReleased: index === 0 ? 18 : 0,
      churnLoc: index === 0 ? 1234 : null,
    }))
    const model = trendModel(rows, 'volume', ALL_CONTROLS)
    expect(model.series.find((item) => item.key === 'features-released').values).toEqual([18, 0])
    expect(model.series.find((item) => item.key === 'code-churn')).toMatchObject({
      key: 'code-churn',
      label: 'Code churn',
      axis: 'churn',
      values: [1234, null],
    })
    expect(model.series.filter((item) => item.key !== 'code-churn').every((item) => item.axis === 'count'))
      .toBe(true)
    expect(model.axes.map((axis) => axis.key)).toEqual(['count', 'churn'])
    expect(model.axes[0]).toMatchObject({ key: 'count', side: 'left', max: 50 })
    expect(model.axes[1]).toMatchObject({
      key: 'churn',
      side: 'right',
      label: 'churn (LOC)',
    })
  })

  it('keeps delivery overlays when type chips hide ticket series', () => {
    const rows = toTrendRows(buckets).map((row, index) => ({
      ...row,
      featuresReleased: 18,
      churnLoc: index === 0 ? 1234 : 0,
    }))
    const model = trendModel(rows, 'volume', {
      types: ['escalated'],
      volumeMetrics: ['fixed'],
    })
    expect(model.series.map((item) => item.key)).toEqual([
      'fixed-escalated',
      'features-released',
      'code-churn',
    ])
    expect(model.series.find((item) => item.key === 'fixed-escalated').axis).toBe('fixed')
    expect(model.series.find((item) => item.key === 'features-released').axis).toBe('fixed')
    expect(model.series.find((item) => item.key === 'code-churn').axis).toBe('churn')
  })
})

describe('renderTrend', () => {
  it('selects the nearest visible series point when hit circles overlap', () => {
    const points = [
      { series: 'generated-all', x: 58, y: 120 },
      { series: 'fixed-all', x: 58, y: 115.84 },
    ]
    expect(nearestTrendPoint(points, { x: 58, y: 120 })).toEqual(points[0])
    expect(nearestTrendPoint(points, { x: 58, y: 115.84 })).toEqual(points[1])
    expect(nearestTrendPoint([
      { series: 'generated-all', x: 58, y: 120 },
      { series: 'features-released', x: 58, y: 120 },
    ], { x: 58, y: 120 })).toEqual({ series: 'generated-all', x: 58, y: 120 })
  })

  it('builds a pure tooltip view model and standalone SVG fragment', () => {
    const rows = toTrendRows(buckets)
    const tooltip = { i: 0, series: 'fixed-all' }
    expect(trendTooltipViewModel(rows, 'volume', tooltip, ALL_CONTROLS)).toMatchObject({
      x: 58,
      y: plotY(43, niceMax(43)),
      lines: ['26.07', 'Release assignment (All) 43'],
    })
    expect(renderTrendTooltip(rows, 'volume', tooltip, ALL_CONTROLS)).toMatch(/<g data-trend-tooltip/)
    expect(renderTrendTooltip(rows, 'volume', null, ALL_CONTROLS)).toBe('')
  })

  it('keeps high first and last tooltip panels fully inside the trend bounds', () => {
    const rows = toTrendRows(buckets).map((row, index) => ({
      ...row,
      generatedAll: index === 0 ? 199 : 200,
    }))
    const views = [
      trendTooltipViewModel(rows, 'volume', { i: 0, series: 'generated-all' }, {
        types: ['all'],
        volumeMetrics: ['generated'],
      }),
      trendTooltipViewModel(rows, 'volume', { i: 1, series: 'generated-all' }, {
        types: ['all'],
        volumeMetrics: ['generated'],
      }),
    ]
    for (const view of views) {
      const left = view.x + view.boxX
      const top = view.y + view.boxY
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left + view.width).toBeLessThanOrEqual(TREND_W)
      expect(top).toBeGreaterThanOrEqual(0)
      expect(top + view.height).toBeLessThanOrEqual(TREND_H)
      expect(view.boxY).toBeGreaterThan(0)
    }
  })

  it('renders Y ticks, X labels, and an SVG tooltip without inline style', () => {
    const rows = toTrendRows(buckets)
    const html = renderTrend(rows, 'volume', ALL_CONTROLS, { i: 0, series: 'generated-all' })
    expect(html).toMatch(/data-trend/)
    expect(html).toMatch(/data-trend-scroll[^>]*tabindex="0"[^>]*role="region"/)
    expect(html).toMatch(/aria-label="Volume — chronological trend"/)
    expect(html).toMatch(/Report-build \(All\)/)
    expect(html).toMatch(/26\.07/)
    expect(html).toMatch(/Release assignment \(All\)/)
    expect(html).toMatch(/Calendar token \(YY\.MM\)/)
    expect(html).toMatch(/data-trend-point="0"/)
    expect(html).toMatch(/data-kind="generated"/)
    expect(html).toMatch(/data-release="26.07"/)
    expect(html).toMatch(/data-series="generated-all"/)
    expect(html).toMatch(/data-series="fixed-all"/)
    expect(html).toMatch(/data-type="all"/)
    expect(html).toMatch(/data-trend-tooltip/)
    expect(html).not.toMatch(/\sstyle=/)
    expect(renderTrend(rows, 'volume', ALL_CONTROLS, null)).not.toMatch(/data-trend-tooltip/)
  })

  it('renders both volume series on one shared count axis', () => {
    const rows = toTrendRows(buckets)
    const html = renderTrend(rows, 'volume', ALL_CONTROLS, null)
    expect(html).toMatch(new RegExp(`data-trend-axis="count"[^>]*data-axis-max="${niceMax(43)}"`))
    expect(html).not.toMatch(/data-trend-axis="generated"/)
    expect(html).not.toMatch(/data-trend-axis="fixed"/)
    expect(html).not.toMatch(/data-trend-axis="churn"/)
    expect(html).not.toMatch(/data-axis-max="150"/)
    expect(html).toContain(`cy="${plotY(12, niceMax(43))}"`)
    expect(html).toContain(`cy="${plotY(43, niceMax(43))}"`)
  })

  it('renders a right-hand churn axis and omits null churn points', () => {
    const rows = toTrendRows(buckets).map((row, index) => ({
      ...row,
      featuresReleased: index === 0 ? 18 : 0,
      churnLoc: index === 0 ? 1234 : null,
    }))
    const html = renderTrend(rows, 'volume', ALL_CONTROLS, null)
    expect(html).toMatch(new RegExp(`data-trend-axis="count"[^>]*data-axis-max="${niceMax(43)}"`))
    expect(html).toMatch(/data-trend-axis="churn"/)
    expect(html).toMatch(/>churn \(LOC\)</)
    expect(html).toMatch(/Features released/)
    expect(html).toMatch(/Code churn/)
    const churnHits = (html.match(/<circle class="trend-(?:dot|hit)[^>]*>/g) ?? [])
      .filter((tag) => svgAttribute(tag, 'data-series') === 'code-churn')
    expect(churnHits.some((tag) => svgAttribute(tag, 'data-release') === '26.07')).toBe(true)
    expect(churnHits.some((tag) => svgAttribute(tag, 'data-release') === '26.08')).toBe(false)
    const churnPath = html.match(/<path class="trend-line[^>]*d="([^"]+)"/g)
      ?.find((tag) => tag.includes('trend-churn'))
      ?.match(/d="([^"]+)"/)?.[1]
    expect(churnPath).toMatch(/^M/)
    expect(churnPath).not.toMatch(/ L/)
  })

  it('places each visible dot and its same-series hit target at identical coordinates', () => {
    const html = renderTrend(toTrendRows(buckets), 'volume', ALL_CONTROLS, null)
    const circles = html.match(/<circle class="trend-(?:dot|hit)[^>]*>/g) ?? []
    for (const series of ['generated-all', 'fixed-all']) {
      const matching = circles.filter((tag) => (
        svgAttribute(tag, 'data-series') === series
        && svgAttribute(tag, 'data-release') === '26.07'
      ))
      expect(matching).toHaveLength(2)
      const coordinates = matching.map((tag) => [
        svgAttribute(tag, 'cx'),
        svgAttribute(tag, 'cy'),
      ])
      expect(coordinates[1]).toEqual(coordinates[0])
    }
  })

  it('formats visible lead tooltip and axis day values to one decimal place', () => {
    const html = renderTrend(toTrendRows(buckets), 'lead', ALL_CONTROLS, { i: 0, series: 'median-all' })
    expect(html).toMatch(/Median \(All\) 19\.0/)
    expect(html).toMatch(/>0\.0<\/text>/)
  })

  it('breaks lead paths and omits dots, hits, and tooltips at null metrics', () => {
    const rows = toTrendRows(buckets)
    const gapRows = [
      rows[0],
      { ...rows[1], medAll: null, p75All: null },
      { ...rows[1], name: '26.09', medAll: 8, p75All: 14, medEsc: 9, p75Esc: 11 },
    ]
    const html = renderTrend(gapRows, 'lead', { types: ['all'], volumeMetrics: ['generated'] }, null)
    const paths = [...html.matchAll(/<path class="trend-line[^>]*d="([^"]+)"/g)]
      .map((match) => match[1])
    expect(paths).toHaveLength(2)
    expect(paths.every((path) => (path.match(/M/g) ?? []).length === 2)).toBe(true)
    expect(paths.every((path) => !path.includes('L'))).toBe(true)
    const missing = (html.match(/<circle class="trend-(?:dot|hit)[^>]*>/g) ?? [])
      .filter((tag) => svgAttribute(tag, 'data-release') === '26.08')
    expect(missing).toEqual([])
    expect(trendTooltipViewModel(gapRows, 'lead', { i: 1, series: 'median-all' }, {
      types: ['all'],
      volumeMetrics: ['generated'],
    })).toBeNull()
  })

  it.each([
    ['volume', 'generated-all', 'Report-build (All) 12'],
    ['volume', 'fixed-all', 'Release assignment (All) 43'],
    ['volume', 'fixed-escalated', 'Release assignment (Escalated) 5'],
    ['lead', 'median-all', 'Median (All) 19.0'],
    ['lead', 'p75-all', 'p75 (All) 32.0'],
    ['lead', 'median-escalated', 'Median (Escalated) 16.0'],
    ['lead', 'p75-regression', 'p75 (Regression) 30.0'],
  ])('names the selected %s/%s series and raw value in its tooltip', (tab, series, expected) => {
    const html = renderTrend(toTrendRows(buckets), tab, ALL_CONTROLS, { i: 0, series })
    const tooltip = html.match(/<g data-trend-tooltip[\s\S]*?<\/g>/)?.[0]
    expect(tooltip).toContain('26.07')
    expect(tooltip).toContain(expected)
  })

  it.each([
    ['volume', 'generated-all', 'generated', 'all'],
    ['volume', 'fixed-all', 'volume', 'all'],
    ['volume', 'generated-escalated', 'generated', 'escalated'],
    ['lead', 'median-all', 'leadTime', 'all'],
    ['lead', 'p75-all', 'leadTime', 'all'],
    ['lead', 'median-escalated', 'leadTime', 'escalated'],
    ['lead', 'median-regression', 'leadTime', 'regression'],
  ])('makes %s/%s focusable and maps it to the matching bucket', (tab, series, kind, type) => {
    const html = renderTrend(toTrendRows(buckets), tab, ALL_CONTROLS, null)
    const hit = html.match(new RegExp(`<circle class="trend-hit"[^>]*data-series="${series}"[^>]*>`))?.[0]
    expect(hit).toMatch(/tabindex="0"/)
    expect(hit).toMatch(/role="button"/)
    expect(hit).toMatch(new RegExp(`data-kind="${kind}"`))
    expect(hit).toMatch(/data-release="26\.07"/)
    expect(hit).toMatch(new RegExp(`data-type="${type}"`))
    expect(hit).not.toMatch(/data-split=/)
    expect(hit).not.toMatch(/data-side=/)
  })
})
