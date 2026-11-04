import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { areaSetup } from '../../../lib/dashboard/calendar/area-setup.mjs'
import { projection } from '../calendar/ui-fixture.mjs'

// M2: four KPI cards — value, numerator/denominator, sparkline and target. An area with no installed
// source stays one "Not set up" line (M1b, D3).
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const SCRIPTS = ['render.js', 'setup-line.js', 'script-outcomes/view.js', 'pr-measures/view.js', 'feature-execution/view.js',
  'quality/view.js', 'record-view.js', 'calendar-json-display.js', 'calendar-sources.js', 'rtt/view.js', 'rca/view.js',
  'layout/trend-chart.js', 'layout/kpi.js', 'calendar-view.js']
const ALL = { areas: ['rtt', 'script-fix', 'rca', 'feature-testing'], metrics: ['rtt-outcomes', 'script-outcomes', 'pr-measures',
  'rca-membership', 'rca-stages', 'feature-execution', 'candidate-quality', 'issue-attribution'] }
const FEATURE = { id: 'local-feature-execution', reason: 'FEATURE_UNCONFIGURED', action: 'Set QA_PLANS_ROOT, then restart and Sync.' }
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function window() {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of SCRIPTS) dom.window.eval(asset(name))
  return dom.window
}
const kpi = () => window().qaKpiCards

describe('sparkline', () => {
  it('breaks the line at a gap and marks an isolated point', () => {
    const svg = kpi().sparkline([1, null, 3, 4])
    const doc = new JSDOM(svg).window.document
    const path = doc.querySelector('svg.sparkline path').getAttribute('d')
    expect(path.match(/M/g)).toHaveLength(1)
    expect(path.match(/L/g)).toHaveLength(1)
    expect(doc.querySelectorAll('svg.sparkline circle')).toHaveLength(1)
  })
  it('draws nothing for one day or for a range with no proved day', () => {
    expect(kpi().sparkline([3])).toBe('')
    expect(kpi().sparkline([null, null])).toBe('')
  })
})

describe('targetText', () => {
  const segment = (target, start = '2026-10-27', end = '2026-10-30') => ({ metricId: 'rtt-outcomes', start, end, target })
  it.each([
    [[], 'Target unset'],
    [[segment(null)], 'Target unset'],
    [[segment(20)], 'Target 20'],
    [[segment(null, '2026-10-27', '2026-10-28'), segment(20, '2026-10-28', '2026-10-30')], 'Target changed in range · no overall verdict'],
    [[{ ...segment(5), metricId: 'script-outcomes' }], 'Target unset'],
  ])('%j reads as "%s"', (segments, text) => expect(kpi().targetText(segments, 'rtt-outcomes')).toBe(text))
})

function page(data, visibility = ALL) {
  const win = window()
  win.qaCalendarView.render(data, visibility, win.document)
  return win.document
}
const live = (start, end) => {
  const body = projectCalendar({ records: [], sources: [], range: calendarRange(start, end) })
  return { ...body, setup: [FEATURE, ...areaSetup(body, [FEATURE])] }
}

describe('overview', () => {
  it('shows one card per visible area in a multi-day view, with the RTT value, ratio, sparkline and target', () => {
    const document = page({ ...projection, targets: [], setup: [] })
    const cards = [...document.querySelectorAll('#overview > article')]
    expect(cards.map(card => card.dataset.areaCard)).toEqual(['rtt', 'script-fix', 'rca', 'feature-testing'])
    const rtt = cards[0]
    expect(rtt.classList.contains('kpi-card')).toBe(true)
    expect(rtt.querySelector('.kpi-value').textContent).toBe('1')
    expect(rtt.querySelector('.kpi-ratio').textContent).toBe('1 passed / 1 verified')
    expect(rtt.querySelector('svg.sparkline')).not.toBeNull()
    expect(rtt.querySelector('.kpi-target').textContent).toBe('Target unset')
    expect(rtt.querySelector('.kpi-coverage').textContent).toBe('2/3 days complete')
    expect(rtt.textContent).toContain('Current labels only')
  })

  it('keeps the same cards in a single-day view, without a sparkline', () => {
    const one = { ...projection, mode: 'single-day', days: projection.days.slice(0, 1), targets: [], setup: [] }
    const rtt = page(one).querySelector('#overview [data-area-card="rtt"]')
    expect(rtt.querySelector('svg.sparkline')).toBeNull()
    expect(rtt.querySelector('.kpi-coverage').textContent).toBe('Complete coverage')
  })

  it.each([['multi-day', '2026-10-27', '2026-10-29'], ['single-day', '2026-10-27', '2026-10-27']])(
    'an area with no installed source is a card holding one Not set up line (%s)', (_, start, end) => {
      const document = page(live(start, end))
      for (const area of ['script-fix', 'rca', 'feature-testing']) {
        const card = document.querySelector(`#overview [data-area-card="${area}"]`)
        expect(card.children, area).toHaveLength(1)
        expect(card.firstElementChild.classList.contains('not-set-up'), area).toBe(true)
      }
      expect(document.querySelectorAll('#overview > article')).toHaveLength(4)
    })

  it('a multi-day view keeps unset-up areas out of the trend grid', () => {
    const document = page(live('2026-10-27', '2026-10-29'))
    expect(document.querySelectorAll('#trends .not-set-up')).toHaveLength(0)
  })
})
