import { expect, it } from 'vitest'
import { createReminderOccurrenceStore } from '../../../lib/notification/reminder/occurrenceStore.mjs'
import { DUE, NEXT, fixture, reminders, occurrences } from './fixtures.mjs'

it('expires an older pending cycle even while a later cycle is due', async () => {
  const h = await fixture()
  const store = createReminderOccurrenceStore({ outputDir: h.outputDir })
  await store.ensure({ cycleAt: DUE, now: DUE })
  expect((await h.refresh(NEXT)).notification.reminder.status).toBe('delivered')
  expect((await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress').status).toBe('missed')
  expect(reminders(h)).toHaveLength(1)
})

it('expires uncertain attempts exactly at local Monday midnight without erasing their history', async () => {
  const h = await fixture()
  const clients = { postAdaptiveCard: async () => { throw new Error('network timeout') } }
  expect((await h.refresh(DUE, { clients })).notification.reminder.status).toBe('uncertain')
  const result = await h.refresh('2026-11-09T16:00:00.000Z')
  expect(result.notification.reminder.status).toBe('idle')
  const item = (await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress')
  expect(item).toMatchObject({ status: 'missed', attempts: 1, receipts: [{ status: 'uncertain' }] })
  expect(reminders(h)).toHaveLength(0)
})

it('expires unsuccessful past-cycle work even when the next source refresh fails', async () => {
  const h = await fixture()
  await h.refresh(DUE, { clients: { postAdaptiveCard: async () => { throw new Error('network timeout') } } })
  const jiraReads = { ...h.options.jiraReads, getJiraFields: async () => { throw new Error('source offline') } }
  const failed = await h.refresh('2026-11-09T16:00:00.000Z', { jiraReads })
  expect(failed.result.status).toBe('degraded')
  expect((await occurrences(h)).find((item) => item.cycleAt === DUE && item.queue === 'no-progress')).toMatchObject({
    status: 'missed', attempts: 1, receipts: [{ status: 'uncertain' }],
  })
  expect(reminders(h)).toHaveLength(0)
})
