import { expect, it } from 'vitest'
import { buildAdaptiveCardPayload } from '../../../../../../lib/teams/client.mjs'
import { createSnapshotStore } from '../../../lib/snapshot/store.mjs'
import { DUE, fixture, reminders, occurrences, settingsHttp } from './fixtures.mjs'

it('deduplicates same-hour reuse, later refresh, restart, and concurrent publication', async () => {
  const h = await fixture()
  const results = await Promise.allSettled([h.refresh(), h.refresh()])
  expect(results.some((result) => result.status === 'fulfilled')).toBe(true)
  await h.refresh()
  await h.refresh('2026-11-09T02:00:00.000Z')
  expect(reminders(h)).toHaveLength(1)
  expect((await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress')).toMatchObject({ status: 'delivered', attempts: 1 })
})

it.each(['network timeout', 'rejected'])('retries %s on the same occurrence and snapshot', async (message) => {
  const h = await fixture()
  const first = await h.refresh(DUE, { clients: { postAdaptiveCard: async () => { throw new Error(message) } } })
  const initial = first.notification.reminder.occurrence
  expect(initial.status).toBe(message === 'rejected' ? 'failed' : 'uncertain')
  const second = (await h.refresh('2026-11-09T02:00:00.000Z')).notification.reminder.occurrence
  expect(second).toMatchObject({ id: initial.id, snapshotId: initial.snapshotId, status: 'delivered', attempts: 2 })
  expect(second.receipts.map((receipt) => receipt.status)).toEqual([initial.status, 'success'])
  expect(reminders(h)).toHaveLength(1)
})

it('OFF cancels an uncertain occurrence and ON does not retry the disabled cycle', async () => {
  const h = await fixture()
  const http = await settingsHttp(h, () => '2026-11-09T02:00:00.000Z')
  await h.refresh(DUE, { clients: { postAdaptiveCard: async () => { throw new Error('network timeout') } } })
  await http.update(0, false)
  expect((await h.refresh('2026-11-09T02:00:00.000Z')).notification.reminder.status).toBe('disabled')
  expect((await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress')).toMatchObject({
    status: 'cancelled', attempts: 1, receipts: [{ status: 'uncertain' }],
  })
  await http.update(1, true)
  await h.refresh('2026-11-09T03:00:00.000Z')
  expect(reminders(h)).toHaveLength(0)
})

it('rechecks settings after snapshot publication before posting queued work', async () => {
  const h = await fixture()
  const http = await settingsHttp(h, () => DUE)
  const store = createSnapshotStore({ outputDir: h.outputDir })
  const snapshotStore = { ...store, write: async (snapshot) => {
    await store.write(snapshot)
    await http.update(0, false)
  } }
  const result = await h.refresh(DUE, { snapshotStore })
  expect(result.notification.reminder).toMatchObject({ status: 'disabled', occurrence: { status: 'cancelled', receipts: [] } })
  expect(reminders(h)).toHaveLength(0)
})

it('records confirmed success truthfully when OFF arrives during an in-flight Teams request', async () => {
  const h = await fixture()
  const http = await settingsHttp(h, () => DUE)
  let started, finish
  const sending = new Promise((resolve) => { started = resolve })
  const completed = new Promise((resolve) => { finish = resolve })
  const clients = { postAdaptiveCard: async (_url, body, actions, mentions) => {
    if (JSON.stringify(body).includes('No progress ≥14 days')) { started(); await completed }
    h.posted.push(buildAdaptiveCardPayload(body, actions, mentions))
  } }
  const refresh = h.refresh(DUE, { clients })
  await sending
  await http.update(0, false)
  finish()
  expect((await refresh).notification.reminder.status).toBe('delivered')
  await http.update(1, true)
  await h.refresh('2026-11-09T02:00:00.000Z')
  expect(reminders(h)).toHaveLength(1)
  expect((await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress').status).toBe('delivered')
})

it('also suppresses an uncertain retry when OFF→ON occurs entirely between refreshes', async () => {
  const h = await fixture()
  const http = await settingsHttp(h, () => '2026-11-09T02:00:00.000Z')
  await h.refresh(DUE, { clients: { postAdaptiveCard: async () => { throw new Error('network timeout') } } })
  await http.update(0, false)
  await http.update(1, true)
  expect((await h.refresh('2026-11-09T03:00:00.000Z')).notification.reminder.status).toBe('disabled')
  expect((await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress')).toMatchObject({
    status: 'cancelled', attempts: 1, receipts: [{ status: 'uncertain' }],
  })
  expect(reminders(h)).toHaveLength(0)
})
