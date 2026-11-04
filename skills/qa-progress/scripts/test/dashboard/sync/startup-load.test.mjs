import { afterEach, expect, it } from 'vitest'
import { clientFixture, latch, waitFor } from './fixtures/client.mjs'
import { post, settled, startRequest } from './fixtures/local.mjs'

// M2: the page reads calendar and records once on startup. Both wait for the first Sync attempts list,
// so an attempt already finished in that list is inside their snapshot and needs no second publication.
// A consumer that loaded before the list still gets the republish (client-publication.test.mjs).
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
const reads = (ui, path) => ui.calls.filter(call => !call.body && call.path.startsWith(path)).length

it('loads calendar and records once when every Sync in the first list has already finished', async () => {
  const ui = await clientFixture(); cleanup.push(ui.close)
  await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'A', sourceIds: [' A 源 '] })); await settled(ui.url)
  await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'B', sourceIds: ['B'] })); await settled(ui.url)
  let events = 0; ui.document.addEventListener('qa-sync-saved', () => { events += 1 })
  await ui.start(true)
  await waitFor(() => ui.document.querySelectorAll('#record-list [data-record-id]').length === 2, 'startup records')
  await waitFor(() => ui.document.getElementById('status').textContent.includes('calendar day'), 'startup calendar')
  await new Promise(resolve => setTimeout(resolve, 30))
  expect(events).toBe(0)
  expect(reads(ui, '/api/calendar')).toBe(1)
  expect(reads(ui, '/api/records')).toBe(1)
  const first = ui.calls.findIndex(call => call.path === '/api/sync-attempts' && !call.body)
  const calendar = ui.calls.findIndex(call => call.path.startsWith('/api/calendar'))
  expect(first).toBeGreaterThanOrEqual(0)
  expect(calendar).toBeGreaterThan(first)
})

it('still publishes once when a Sync running at startup finishes later', async () => {
  const ui = await clientFixture(); cleanup.push(ui.close)
  const gate = latch(); ui.held.set('B', gate)
  await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'B', sourceIds: ['B'] }))
  let events = 0; ui.document.addEventListener('qa-sync-saved', () => { events += 1 })
  try {
    await ui.start(true)
    await waitFor(() => reads(ui, '/api/records') === 1, 'startup records')
    expect(events).toBe(0)
    gate.release(); await settled(ui.url)
    await waitFor(() => events === 1, 'publication after completion')
    await waitFor(() => ui.document.querySelectorAll('#record-list [data-record-id]').length === 1, 'published record')
    expect(reads(ui, '/api/records')).toBe(2)
  } finally { gate.release() }
})
