import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { projection } from '../calendar/ui-fixture.mjs'

// M2: trend charts get a readable x-axis (thinned ticks) and draw a day without proof as a gap in
// the line, never as a word.
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const SCRIPTS = ['render.js', 'setup-line.js', 'script-outcomes/view.js', 'pr-measures/view.js', 'feature-execution/view.js',
  'quality/view.js', 'record-view.js', 'calendar-json-display.js', 'calendar-sources.js', 'rtt/view.js', 'rca/view.js',
  'layout/trend-chart.js', 'layout/kpi.js', 'calendar-view.js']
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
function window() {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only' })
  opened.push(dom)
  for (const name of SCRIPTS) dom.window.eval(asset(name))
  return dom.window
}
const chart = () => window().qaTrendChart
const parse = svg => new JSDOM(svg).window.document
const dates = (start, count) => Array.from({ length: count }, (_, index) =>
  new Date(Date.parse(`${start}T00:00:00Z`) + index * 86400000).toISOString().slice(0, 10))

describe('ticks', () => {
  it.each([[1, [0]], [3, [0, 1, 2]], [7, [0, 1, 2, 3, 4, 5, 6]], [14, [0, 3, 6, 9, 13]]])('%i days label %j', (count, ticks) =>
    expect(chart().ticks(count)).toEqual(ticks))

  it('keeps long ranges to at most seven labels, always the first and last day, never two neighbours', () => {
    for (const count of [8, 15, 31, 92]) {
      const ticks = chart().ticks(count)
      expect(ticks.length, String(count)).toBeLessThanOrEqual(7)
      expect(ticks[0]).toBe(0)
      expect(ticks.at(-1)).toBe(count - 1)
      expect(ticks.slice(1).every((tick, index) => tick - ticks[index] > 1), String(count)).toBe(true)
    }
  })
})

describe('lineChart', () => {
  const points = dates('2026-10-22', 5).map((date, index) => ({ date, value: [2, 3, null, 1, 4][index], title: `${date} title` }))
  const svg = () => parse(chart().lineChart({ label: 'RTT daily', points }))

  it('breaks the line at a gap and marks the gap day without a word', () => {
    const doc = svg()
    expect(doc.querySelectorAll('circle')).toHaveLength(4)
    expect(doc.querySelectorAll('line.trend-segment')).toHaveLength(2)
    expect(doc.querySelectorAll('.trend-gap')).toHaveLength(1)
    expect(doc.querySelector('.trend-gap title').textContent).toBe('2026-10-24 title')
    expect([...doc.querySelectorAll('text')].map(node => node.textContent).join(' ')).not.toMatch(/gap|unknown|unavailable/i)
  })

  it('labels the thinned ticks as MM-DD and the value scale', () => {
    const doc = svg()
    expect([...doc.querySelectorAll('text.tick')].map(node => node.textContent)).toEqual(['10-22', '10-23', '10-24', '10-25', '10-26'])
    expect([...doc.querySelectorAll('text.scale')].map(node => node.textContent)).toEqual(['4', '0'])
  })
})

describe('calendar trends', () => {
  const day = (date, status, count) => ({ ...projection.days[0], date, rtt: { ...projection.days[0].rtt, status, retainedCount: count } })
  const fortnight = dates('2026-10-22', 14).map((date, index) => day(date, index === 7 ? 'unknown' : 'complete', index % 4))
  const render = data => { const win = window(); win.qaCalendarView.render(data, { areas: ['rtt', 'rca'], metrics: ['rtt-outcomes', 'rca-stages'] }, win.document); return win.document }

  it('the RTT trend shows at most seven readable date labels and a gap for an unproved day', () => {
    const document = render({ ...projection, days: fortnight, targets: [], setup: [] })
    const rtt = document.querySelector('#trends [data-area-card="rtt"]')
    const ticks = [...rtt.querySelectorAll('text.tick')].map(node => node.textContent)
    expect(ticks).toEqual(['10-22', '10-25', '10-28', '10-31', '11-04'])
    expect(rtt.querySelectorAll('circle')).toHaveLength(13)
    expect(rtt.querySelectorAll('.trend-gap')).toHaveLength(1)
  })

  it('RCA stage series draw gaps without the word "gap"', () => {
    const body = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-25', '2026-10-27') })
    const document = render({ ...body, setup: [] })
    expect(document.querySelectorAll('#trends .rca-gap')).toHaveLength(12)
    expect([...document.querySelectorAll('#trends text')].map(node => node.textContent)).not.toContain('gap')
  })
})
