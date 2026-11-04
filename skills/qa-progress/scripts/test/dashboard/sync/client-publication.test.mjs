import { afterEach, expect, it } from 'vitest'
import { clientFixture, latch, waitFor } from './fixtures/client.mjs'
import { settled } from './fixtures/local.mjs'
import { edit } from '../record-repair3-fixture.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })

it('publishes unselected B terminal once to real record/calendar consumers while preserving A draft and receipt focus', async () => {
  const ui = await clientFixture(); cleanup.push(ui.close)
  await ui.start(true); ui.dates(); ui.choose([' A 源 ']); await ui.click()
  await settled(ui.url)
  await waitFor(() => ui.document.querySelectorAll('#record-list [data-record-id]').length === 1)
  const a = ui.document.getElementById('sync-history').value
  edit(ui.dom, 'ai-verify-pass', 'A unsaved draft')
  const gate = latch(); ui.held.set('B', gate)
  let events = 0; ui.document.addEventListener('qa-sync-saved', () => { events += 1 })
  try {
    ui.choose(['B']); await ui.click(); ui.select(a)
    const detail = ui.document.querySelector('#sync-receipts details'); detail.open = true
    const summary = detail.querySelector('summary'); summary.focus()
    gate.release(); await settled(ui.url)
    await waitFor(() => ui.document.querySelectorAll('#record-list [data-record-id]').length === 2, 'new B record publication')
    await waitFor(() => ui.document.getElementById('status').textContent.includes('0 eligible'), 'qualified calendar publication')
    expect(ui.document.getElementById('status').textContent).toContain('0 eligible')
    expect(ui.document.getElementById('rtt-range').textContent).toContain('identity-unproven')
    expect(ui.document.getElementById('sync-history').value).toBe(a)
    expect(ui.document.getElementById('correction-reason').value).toBe('A unsaved draft')
    expect(detail.open).toBe(true); expect(ui.document.activeElement).toBe(summary)
    expect(events).toBe(1)
  } finally { gate.release() }
})

it('first-observed terminal refresh defeats a pre-completion startup snapshot without repeated publication', async () => {
  const ui = await clientFixture(); cleanup.push(ui.close)
  const gate = latch(); let loads = 0
  const actual = ui.dom.window.fetch
  ui.dom.window.fetch = async (path, options) => {
    const response = await actual(path, options)
    if (path === '/api/records' && ++loads === 1) await gate.promise
    return response
  }
  ui.execute(['render.js', 'record-view.js', 'record-ui.js'])
  try {
    await waitFor(() => loads === 1)
    const { post, startRequest } = await import('./fixtures/local.mjs')
    await post(ui.url, '/api/sync-attempts', startRequest({ sourceIds: ['B'] })); await settled(ui.url)
    let events = 0; ui.document.addEventListener('qa-sync-saved', () => { events += 1 })
    await ui.start(); ui.dates()
    await waitFor(() => ui.document.querySelectorAll('#record-list [data-record-id]').length === 1)
    gate.release(); await new Promise(resolve => setTimeout(resolve, 20))
    expect(ui.document.querySelectorAll('#record-list [data-record-id]')).toHaveLength(1)
    expect(events).toBe(1)
    const held = latch(); ui.held.set(' A 源 ', held); ui.choose([' A 源 ']); await ui.click()
    let before = ui.calls.length
    await waitFor(() => ui.calls.length > before)
    before = ui.calls.length
    await waitFor(() => ui.calls.length > before)
    expect(events).toBe(1)
    held.release(); await settled(ui.url)
    await waitFor(() => events === 2)
  } finally { gate.release() }
})

// M2: the full page defers its first calendar/records read until the first attempts list (startup.js), so
// receipts already finished in that list are inside the startup snapshot and are not published again.
it('first-observed terminal receipts are inside the startup snapshot, so nothing is published again', async () => {
  const ui = await clientFixture(); cleanup.push(ui.close)
  const { post, startRequest } = await import('./fixtures/local.mjs')
  await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'A', sourceIds: [' A 源 '] })); await settled(ui.url)
  await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'B', sourceIds: ['B'] })); await settled(ui.url)
  let events = 0; ui.document.addEventListener('qa-sync-saved', () => { events += 1 })
  await ui.start(true)
  await waitFor(() => ui.document.querySelectorAll('#record-list [data-record-id]').length === 2)
  expect(events).toBe(0)
  expect(ui.calls.filter(call => call.path === '/api/records')).toHaveLength(1)
  expect(ui.reads).toEqual([' A 源 ', 'B'])
})
