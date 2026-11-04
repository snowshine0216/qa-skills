import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { runInContext } from 'node:vm'
import { projection, settle } from './ui-fixture.mjs'

const opened = []
afterEach(() => opened.splice(0).forEach(dom => dom.window.close()))
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
const response = date => ({ ...projection, mode: 'single-day',
  days: [{ ...projection.days[0], date }], span: { rtt: { ...projection.span.rtt } } })

function delayedUi() {
  const dom = new JSDOM(asset('index.html'), { runScripts: 'outside-only',
    url: 'http://127.0.0.1:8117/?start=2026-10-27&end=2026-10-27' })
  opened.push(dom)
  const pending = []
  dom.window.fetch = input => new Promise((resolve, reject) => pending.push({ input: String(input), resolve, reject }))
  const context = dom.getInternalVMContext()
  for (const name of ['calendar-state.js', 'calendar-json-display.js','calendar-sources.js', 'layout/trend-chart.js', 'layout/kpi.js', 'layout/evidence-table.js', 'calendar-view.js', 'dashboard.js']) {
    runInContext(asset(name), context)
  }
  return { dom, document: dom.window.document, pending }
}

const finish = (pending, index, date) => pending[index].resolve({ ok: true,
  json: async () => response(date) })

it('invalidates pending success and error results for an invalid current view', async () => {
  const { dom, document, pending } = delayedUi()
  finish(pending, 0, '2026-10-27')
  await settle()
  expect(document.getElementById('mode-heading').textContent).toContain('2026-10-27')

  document.getElementById('end').value = '2026-10-28'
  document.getElementById('end').dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  document.getElementById('end').value = '2026-10-27'
  document.getElementById('start').value = '2026-10-30'
  document.getElementById('start').dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  expect(pending).toHaveLength(2)
  expect(document.getElementById('mode-heading').textContent).toBe('')
  expect(document.getElementById('status').textContent).toContain('invalid view range')

  finish(pending, 1, '2026-10-28')
  await settle()
  document.dispatchEvent(new dom.window.CustomEvent('qa-record-saved'))
  await settle()
  expect(pending).toHaveLength(2)
  expect(document.getElementById('mode-heading').textContent).toBe('')
  expect(document.getElementById('status').textContent).toContain('invalid view range')
})

it('does not replace invalid-view status with a stale request error', async () => {
  const { dom, document, pending } = delayedUi()
  finish(pending, 0, '2026-10-27')
  await settle()
  document.getElementById('end').value = '2026-10-28'
  document.getElementById('end').dispatchEvent(new dom.window.Event('change', { bubbles: true }))
  document.getElementById('end').value = '2026-10-27'
  document.getElementById('start').value = '2026-10-30'
  document.getElementById('start').dispatchEvent(new dom.window.Event('change', { bubbles: true }))

  pending[1].reject(new Error('STALE_REQUEST_FAILURE'))
  await settle()
  expect(document.getElementById('mode-heading').textContent).toBe('')
  expect(document.getElementById('status').textContent).toContain('invalid view range')
  expect(document.getElementById('status').textContent).not.toContain('STALE_REQUEST_FAILURE')
})
