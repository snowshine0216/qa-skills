import { expect, it } from 'vitest'
import { fixture, DUE, NEXT, occurrences } from './fixtures.mjs'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'
import { createReminderOccurrenceStore } from '../../../lib/notification/reminder/occurrenceStore.mjs'
import { readFile, rename } from 'node:fs/promises'

const scheduled = (h) => h.posted.filter((payload) => JSON.stringify(payload).includes('unique issues'))
const due = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)

it('rereads saved NP OFF after awaiting cancellation of the disabled HR claim', async () => {
  const h = await fixture({ noProgressOnly: false })
  const settings = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => DUE })
  const otherClient = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => DUE })
  let cancelledDuringSave = false
  let disabledReview = false
  const occurrenceStore = createReminderOccurrenceStore({ outputDir: h.outputDir, io: {
    rename: async (source, target) => {
      const items = JSON.parse(await readFile(source, 'utf8')).occurrences.filter((item) => item.cycleAt === DUE)
      if (!disabledReview && items.length === 2 && items.every((item) => item.status === 'sending')) {
        await settings.update({ expectedRevision: 0, humanReviewEnabled: false })
        disabledReview = true
      }
      if (!cancelledDuringSave && items.some((item) => item.queue === 'human-review' && item.status === 'cancelled')
        && items.some((item) => item.queue === 'no-progress' && item.status === 'sending')) {
        expect(await otherClient.read()).toMatchObject({ noProgressEnabled: true, humanReviewEnabled: false })
        await otherClient.update({ expectedRevision: 1, noProgressEnabled: false })
        cancelledDuringSave = true
      }
      await rename(source, target)
    },
  } })
  const result = await h.refresh(DUE, { occurrenceStore, settingsStore: settings })
  expect(cancelledDuringSave).toBe(true)
  expect(scheduled(h)).toHaveLength(0)
  expect(result.notification.reminder.status).toBe('disabled')
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  expect(saved.every((item) => item.status === 'cancelled' && item.receipts.length === 0)).toBe(true)
  expect(await settings.read()).toMatchObject({ noProgressEnabled: false, humanReviewEnabled: false })
  await settings.update({ expectedRevision: 2, noProgressEnabled: true, humanReviewEnabled: true })
  await h.refresh('2026-11-09T02:00:00.000Z')
  expect(scheduled(h)).toHaveLength(0)
  await h.refresh(NEXT)
  expect(scheduled(h)).toHaveLength(1)
  expect(JSON.stringify(scheduled(h)[0])).toContain('No progress ≥14 days')
  expect(JSON.stringify(scheduled(h)[0])).toContain('Needs AI or human schedule')
})
