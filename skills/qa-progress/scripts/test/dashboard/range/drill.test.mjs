import { afterEach, expect, it } from 'vitest'
import { projection, settle, startUi } from '../calendar/ui-fixture.mjs'
import { shanghaiToday } from '../../../lib/dashboard/query.mjs'

// M5: a trend point or a daily-breakdown day header drills into that single day. The drill is a history
// entry, so Back (or the page's own Back button) returns to the range it came from.
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
const start = (...args) => { const fixture = startUi(...args); opened.push(fixture.dom); return fixture }
const calendarCalls = calls => calls.filter(call => call.startsWith('/api/calendar'))
const lastQuery = calls => Object.fromEntries(new URLSearchParams(calendarCalls(calls).at(-1).split('?')[1]))
const params = dom => Object.fromEntries(new URLSearchParams(dom.window.location.search))
const click = (dom, node) => node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
const key = (dom, node, name) => node.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
const popped = () => new Promise(resolve => setTimeout(resolve, 20))
const singleDay = { ...projection, mode: 'single-day', days: [projection.days[0]] }

it('a day header in the multi-day breakdown is a button that opens that day', async () => {
  const { dom, document, calls } = start()
  await settle()
  const header = document.querySelector('#daily-groups .day-head [data-drill-date="2026-10-28"]')
  expect(header.tagName).toBe('BUTTON')
  expect(header.getAttribute('aria-label')).toBe('Show only 2026-10-28')
  click(dom, header)
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-28', end: '2026-10-28', syncStart: '2026-10-01', syncEnd: '2026-10-26' })
  expect(lastQuery(calls)).toEqual({ start: '2026-10-28', end: '2026-10-28' })
  expect(dom.window.history.state.drilledFrom).toEqual({ start: '2026-10-27', end: '2026-10-29' })
  const back = document.getElementById('view-back')
  expect(back.hidden).toBe(false)
  expect(back.textContent).toContain('Back to 2026-10-27 → 10-29 · 3 days')
  expect(calls.some(call => /sync|attempt|provider/i.test(call))).toBe(false)
})

it('after a drill the view bar is brought into view and focus lands on the view range control', async () => {
  const { dom, document } = start()
  await settle()
  const scrolled = []
  dom.window.HTMLElement.prototype.scrollIntoView = function () { scrolled.push(this.id) }
  click(dom, document.querySelector('#daily-groups [data-drill-date="2026-10-28"]'))
  await settle()
  expect(scrolled).toEqual(['calendar-controls'])
  expect(document.activeElement.id).toBe('view-range')
  expect(document.getElementById('view-range').getAttribute('aria-label')).toContain('2026-10-28 · 1 day')
})

it('Back returns from the drilled day to the range, from the page button or the browser', async () => {
  const { dom, document, calls } = start()
  await settle()
  click(dom, document.querySelector('#daily-groups [data-drill-date="2026-10-28"]'))
  await settle()
  document.getElementById('view-back').focus()
  click(dom, document.getElementById('view-back'))
  await popped()
  expect(params(dom)).toMatchObject({ start: '2026-10-27', end: '2026-10-29' })
  expect(lastQuery(calls)).toEqual({ start: '2026-10-27', end: '2026-10-29' })
  expect(document.getElementById('view-back').hidden).toBe(true)
  expect(document.activeElement.id).toBe('view-range')
  expect(document.getElementById('view-range').textContent).toContain('2026-10-27 → 10-29')
  dom.window.history.forward()
  await popped()
  expect(params(dom)).toMatchObject({ start: '2026-10-28', end: '2026-10-28' })
  expect(document.getElementById('view-back').hidden).toBe(false)
})

it('a trend day is a keyboard-reachable target with a full-height hit area', async () => {
  const { dom, document } = start()
  await settle()
  const slot = document.querySelector('#trends [data-drill-date="2026-10-27"]')
  expect(slot.getAttribute('role')).toBe('button')
  expect(slot.getAttribute('tabindex')).toBe('0')
  expect(slot.getAttribute('aria-label')).toMatch(/^Show only 2026-10-27/)
  expect(slot.querySelector('.trend-hit')).not.toBeNull()
  expect(slot.closest('svg').getAttribute('role')).toBe('group')
  key(dom, slot, 'Enter')
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-27', end: '2026-10-27' })
})

it('a click on a gap day in the trend drills too, so the day says why it is a gap', async () => {
  const { dom, document } = start()
  await settle()
  click(dom, document.querySelector('#trends [data-drill-date="2026-10-29"] .trend-hit'))
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-29', end: '2026-10-29' })
})

it('a single-day view has nothing to drill into', async () => {
  const { document } = start(singleDay, 'http://127.0.0.1:8117/?start=2026-10-27&end=2026-10-27')
  await settle()
  expect(document.querySelectorAll('[data-drill-date]')).toHaveLength(0)
  expect(document.querySelector('#daily-groups .day-head b').textContent).toBe('2026-10-27')
})

it.each(['day header', 'trend point'])('today → last 14 days → one day takes two clicks (%s)', async target => {
  const { dom, document } = start(projection, 'http://127.0.0.1:8117/')
  await settle()
  const today = shanghaiToday(new Date())
  expect(params(dom)).toMatchObject({ start: today, end: today })
  let clicks = 0
  document.addEventListener('click', () => { clicks += 1 }, true)
  click(dom, document.querySelector('.quick-ranges [data-quick="last-14"]'))
  await settle()
  const selector = target === 'day header' ? '#daily-groups [data-drill-date="2026-10-28"]' : '#trends [data-drill-date="2026-10-28"]'
  click(dom, document.querySelector(selector))
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-28', end: '2026-10-28' })
  expect(clicks).toBe(2)
})
