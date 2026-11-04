import { afterEach, expect, it } from 'vitest'
import { settle, startUi } from '../calendar/ui-fixture.mjs'
import { shanghaiToday } from '../../../lib/dashboard/query.mjs'

// M5 (D2): one range control per range, ◀ ▶ and quick ranges on the view bar. View and Sync stay
// independent: changing the view never starts a Sync or touches the Sync dates, and the URL keeps both.
const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
const start = (...args) => { const fixture = startUi(...args); opened.push(fixture.dom); return fixture }
const calendarCalls = calls => calls.filter(call => call.startsWith('/api/calendar'))
const lastQuery = calls => new URLSearchParams(calendarCalls(calls).at(-1).split('?')[1])
const params = dom => Object.fromEntries(new URLSearchParams(dom.window.location.search))
const click = (dom, node) => node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
const text = node => node.textContent.replace(/\s+/g, ' ').trim()

it('replaces the four native date inputs with one range control per range', async () => {
  const { document } = start()
  await settle()
  expect(document.querySelectorAll('input[type="date"]')).toHaveLength(0)
  expect(['start', 'end', 'syncStart', 'syncEnd'].map(id => document.getElementById(id).type)).toEqual(Array(4).fill('hidden'))
  expect(text(document.getElementById('view-range'))).toContain('2026-10-27 → 10-29 · 3 days')
  expect(text(document.getElementById('sync-range'))).toContain('2026-10-01 → 10-26 · 26 days')
  expect(document.getElementById('view-range').getAttribute('aria-haspopup')).toBe('dialog')
  expect(document.getElementById('sync-range').getAttribute('aria-controls')).toBe('sync-range-panel')
  expect([...document.querySelectorAll('.quick-ranges [data-quick]')].map(text)).toEqual(['Today', 'Last 7', 'Last 14', 'This month'])
})

it('Last 14 is one click: one calendar read, the URL follows, Sync is untouched', async () => {
  const { dom, document, calls } = start()
  await settle()
  click(dom, document.querySelector('.quick-ranges [data-quick="last-14"]'))
  await settle()
  const today = shanghaiToday(new Date())
  expect(calendarCalls(calls)).toHaveLength(2)
  expect(Object.fromEntries(lastQuery(calls))).toEqual({ start: addDays(today, -13), end: today })
  expect(params(dom)).toMatchObject({ start: addDays(today, -13), end: today, syncStart: '2026-10-01', syncEnd: '2026-10-26' })
  expect(document.querySelector('[data-quick="last-14"]').getAttribute('aria-pressed')).toBe('true')
  expect(document.querySelector('[data-quick="today"]').getAttribute('aria-pressed')).toBe('false')
  expect(document.getElementById('view-next').disabled).toBe(true)
  expect(calls.some(call => /sync|attempt|provider/i.test(call))).toBe(false)
})

it('◀ ▶ move the view by its own length and say so', async () => {
  const { dom, document, calls } = start()
  await settle()
  const previous = document.getElementById('view-prev')
  expect(previous.getAttribute('aria-label')).toBe('Previous 3 days')
  click(dom, previous)
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-24', end: '2026-10-26', syncStart: '2026-10-01' })
  click(dom, document.getElementById('view-next'))
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-27', end: '2026-10-29' })
  expect(Object.fromEntries(lastQuery(calls))).toEqual({ start: '2026-10-27', end: '2026-10-29' })
  expect(calendarCalls(calls)).toHaveLength(3)
})

it('the view popover commits the view; the Sync popover commits only Sync', async () => {
  const { dom, document, calls } = start()
  await settle()
  click(dom, document.getElementById('view-range'))
  click(dom, document.querySelector('#view-range-panel [data-day="2026-10-20"]'))
  click(dom, document.querySelector('#view-range-panel [data-day="2026-10-25"]'))
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-20', end: '2026-10-25', syncStart: '2026-10-01', syncEnd: '2026-10-26' })
  expect(text(document.getElementById('view-range'))).toContain('2026-10-20 → 10-25 · 6 days')
  expect(calendarCalls(calls)).toHaveLength(2)
  click(dom, document.getElementById('sync-range'))
  click(dom, document.querySelector('#sync-range-panel [data-day="2026-10-05"]'))
  click(dom, document.querySelector('#sync-range-panel [data-day="2026-10-02"]'))
  await settle()
  expect(params(dom)).toMatchObject({ start: '2026-10-20', end: '2026-10-25', syncStart: '2026-10-02', syncEnd: '2026-10-05' })
  expect([document.getElementById('syncStart').value, document.getElementById('syncEnd').value]).toEqual(['2026-10-02', '2026-10-05'])
  expect(text(document.getElementById('sync-range'))).toContain('2026-10-02 → 10-05 · 4 days')
  expect(document.getElementById('sync-error').hidden).toBe(true)
  expect(calendarCalls(calls)).toHaveLength(2)
  expect(calls.some(call => /sync|attempt|provider/i.test(call))).toBe(false)
})

it('Sync offers quick ranges inside its popover', async () => {
  const { dom, document } = start()
  await settle()
  click(dom, document.getElementById('sync-range'))
  click(dom, document.querySelector('#sync-range-panel [data-quick="last-7"]'))
  await settle()
  const today = shanghaiToday(new Date())
  expect(params(dom)).toMatchObject({ syncStart: addDays(today, -6), syncEnd: today, start: '2026-10-27', end: '2026-10-29' })
})

it('an old URL with only view dates still loads, with Sync on today', async () => {
  const { dom, document, calls } = start(undefined, 'http://127.0.0.1:8117/?start=2026-10-27&end=2026-10-29')
  await settle()
  const today = shanghaiToday(new Date())
  expect(Object.fromEntries(lastQuery(calls))).toEqual({ start: '2026-10-27', end: '2026-10-29' })
  expect(params(dom)).toMatchObject({ syncStart: today, syncEnd: today })
  expect(text(document.getElementById('sync-range'))).toContain(`${today} · 1 day`)
})

it('an invalid URL range is shown as written and still reported', async () => {
  const { document, calls } = start(undefined, 'http://127.0.0.1:8117/?start=2026-10-30&end=2026-10-27')
  await settle()
  expect(document.getElementById('view-error').textContent).toContain('Start must be on or before End')
  expect(text(document.getElementById('view-range'))).toContain('2026-10-30 → 2026-10-27')
  expect(calendarCalls(calls)).toHaveLength(0)
})
