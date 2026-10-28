import { afterEach, expect, it } from 'vitest'
import { settle, startUi } from './ui-fixture.mjs'

const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
const start = () => {
  const fixture = startUi()
  opened.push(fixture.dom)
  return fixture
}
const calendarCalls = calls => calls.filter(call => call.startsWith('/api/calendar'))

it('keeps view and Sync URL state independent without acquisition', async () => {
  const { document, calls } = start()
  await settle()
  expect(['start', 'end', 'syncStart', 'syncEnd'].map(id => document.getElementById(id).value))
    .toEqual(['2026-10-27', '2026-10-29', '2026-10-01', '2026-10-26'])
  expect([...document.querySelectorAll('[name="area"]:checked')].map(input => input.value))
    .toEqual(['rtt', 'rca'])
  expect(document.getElementById('daily-groups').textContent).toContain('2026-10-28')
  expect(document.getElementById('daily-groups').textContent).toContain('Complete empty')
  expect(document.getElementById('daily-groups').textContent).toContain('Unknown gap')
  expect(calendarCalls(calls)).toHaveLength(1)
  expect(calls.some(call => /sync|attempt|provider/i.test(call))).toBe(false)
})

it('hides and restores metrics without refetching, then refreshes after a correction', async () => {
  const { dom, document, calls } = start()
  await settle()
  const metric = document.querySelector('[name="metric"][value="rtt-outcomes"]')
  metric.checked = false
  metric.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  expect(document.querySelector('[data-area-card="rtt"]')).toBeNull()
  expect(document.getElementById('daily-groups').textContent).not.toContain('retained verification records')
  metric.checked = true
  metric.dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  expect(document.querySelector('[data-area-card="rtt"]')).not.toBeNull()
  expect(calendarCalls(calls)).toHaveLength(1)
  document.dispatchEvent(new dom.window.CustomEvent('qa-record-saved'))
  await settle()
  expect(calendarCalls(calls)).toHaveLength(2)
})

it('keeps invalid view and Sync validation local and editable', async () => {
  const { dom, document, calls } = start()
  await settle()
  document.getElementById('start').value = '2026-10-30'
  document.getElementById('start').dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  expect(document.getElementById('view-error').textContent).toContain('Start must be on or before End')
  expect(document.getElementById('syncStart').value).toBe('2026-10-01')
  expect(document.getElementById('syncStart').disabled).toBe(false)
  document.getElementById('syncStart').value = '2026-10-28'
  document.getElementById('syncStart').dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  expect(document.getElementById('sync-error').textContent).toContain('Sync start must be on or before Sync end')
  expect(document.getElementById('view-error').textContent).toContain('Start must be on or before End')
  expect(calendarCalls(calls)).toHaveLength(1)
})
