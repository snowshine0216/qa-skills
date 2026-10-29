import { afterEach, expect, it } from 'vitest'
import { clientFixture, waitFor } from './fixtures/client.mjs'
import { settled, post, startRequest } from './fixtures/local.mjs'
const cleanup = []
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close() })
async function setup(options) { const ui = await clientFixture(options); cleanup.push(ui.close); await ui.start(); ui.dates(); return ui }
const posts = ui => ui.calls.filter(call => call.body)

it('replays unknown primary A after B acknowledgement and date/source A→B→A without allocating again', async () => {
  const ui = await setup()
  ui.fault.lose = 1; ui.choose([' A 源 ']); await ui.click()
  const a = posts(ui)[0].body
  // Absence is not acknowledgement. B gets a real durable POST acknowledgement.
  ui.fault.list = async () => ({ ok: true, json: async () => ({ attempts: [] }) })
  ui.dates('2026-10-02'); ui.choose(['B']); await ui.click()
  ui.dates(); ui.choose([' A 源 ']); await ui.click()
  expect(posts(ui)[2].body).toEqual(a)
  expect(await settled(ui.url)).toHaveLength(2)
  expect(ui.reads).toEqual([' A 源 ', 'B'])
  expect(ui.sql('SELECT generation FROM sync_source_fences').map(row => row.generation)).toEqual([1, 1])
})

it('replays captured Retry parent A after B and retains original revision/body after parent changes', async () => {
  const ui = await setup({ failing: true })
  const a = (await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'parentA' }))).body
  const b = (await post(ui.url, '/api/sync-attempts', startRequest({ mutationId: 'parentB' }))).body
  const parents = await settled(ui.url)
  // Refresh actual history by an acknowledged new primary, then select the durable parents.
  await ui.click(); await settled(ui.url)
  await waitFor(() => ui.document.querySelector(`#sync-history option[value="${a.attemptId}"]`))
  ui.select(a.attemptId); ui.fault.lose = 2; await ui.click(true)
  const captured = posts(ui).at(-1).body
  ui.select(b.attemptId); await ui.click(true)
  ui.select(a.attemptId); ui.dates('2026-10-25', '2026-10-01'); ui.choose([]); await ui.click(true)
  expect(posts(ui).at(-1).body).toEqual(captured)
  const attempts = await settled(ui.url)
  expect(attempts.filter(attempt => attempt.parentAttemptId === a.attemptId)).toHaveLength(1)
  expect(attempts.filter(attempt => attempt.parentAttemptId === b.attemptId)).toHaveLength(1)
  expect(captured.expectedRevision).toBe(parents.find(parent => parent.attemptId === a.attemptId).revision)
  expect(attempts.find(attempt => attempt.parentAttemptId === a.attemptId).request.syncStart).toBe('2026-10-01')
})
