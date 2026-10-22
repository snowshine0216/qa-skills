import { expect, it } from 'vitest'
import { estimatePayloadSize } from '../../../../../../lib/teams/client.mjs'
import { buildCombinedReminderCard } from '../../../lib/notification/reminder/combinedCard.mjs'
import { buildNoProgressReminderCard } from '../../../lib/notification/reminder/card.mjs'
import { createSnapshotStore } from '../../../lib/snapshot/store.mjs'
import { noProgressSection } from '../../../lib/snapshot/reminder.mjs'
import { bundle } from '../../biIntake/fixtures.mjs'
import { fixture, DUE, occurrences } from './fixtures.mjs'

const nextAt = '2026-11-23T01:00:00.000Z'
const oversizedBaseUrl = `https://${'x'.repeat(9_000)}@triage.example.test/`
const scheduled = (h) => h.posted.filter((payload) => JSON.stringify(payload).includes('unique issues'))
const dueOccurrences = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)

const sectionsFor = async (h) => {
  const store = createSnapshotStore({ outputDir: h.outputDir })
  return Promise.all((await dueOccurrences(h)).map(async (item) => ({
    ...item, snapshot: await store.read(item.snapshotId),
  })))
}

it('throws when only the combined human-review link pushes the outgoing payload over its size limit', async () => {
  const h = await fixture({ noProgressOnly: false })
  await h.refresh(DUE)
  const sections = await sectionsFor(h)
  const snapshot = sections[0].snapshot
  const progress = buildNoProgressReminderCard({ snapshot: noProgressSection(snapshot),
    operationalBaseUrl: oversizedBaseUrl, nextAt })

  expect(estimatePayloadSize(progress.payload)).toBeLessThan(28_000)
  expect(() => buildCombinedReminderCard({ sections, operationalBaseUrl: oversizedBaseUrl, nextAt }))
    .toThrow('reminder_card_too_large')
})

it('fails both claims without posting, then retries the same snapshots successfully in-cycle', async () => {
  const h = await fixture({ noProgressOnly: false })
  const failed = (await h.refresh(DUE, { operationalBaseUrl: oversizedBaseUrl })).notification.reminder

  expect(failed).toMatchObject({ status: 'operational_error', reason: 'reminder_card_too_large' })
  expect(scheduled(h)).toHaveLength(0)
  const first = await dueOccurrences(h)
  const snapshotIds = first.map(({ snapshotId }) => snapshotId)
  expect(first).toHaveLength(2)
  expect(first.map(({ queue }) => queue).toSorted()).toEqual(['human-review', 'no-progress'])
  for (const item of first) expect(item).toMatchObject({ status: 'failed', attempts: 1, claimUntil: null,
    receipts: [expect.objectContaining({ status: 'failed', reason: 'reminder_card_too_large', sent: false })] })

  const retried = (await h.refresh('2026-11-09T02:00:00.000Z', {
    operationalBaseUrl: 'https://triage.example.test/',
  })).notification.reminder

  expect(retried.status).toBe('delivered')
  const second = await dueOccurrences(h)
  expect(second.map(({ snapshotId }) => snapshotId)).toEqual(snapshotIds)
  for (const item of second) expect(item).toMatchObject({ status: 'delivered', attempts: 2, claimUntil: null,
    receipts: [
      expect.objectContaining({ status: 'failed', reason: 'reminder_card_too_large', sent: false }),
      expect.objectContaining({ status: 'success', sent: true }),
    ],
  })
  expect(scheduled(h)).toHaveLength(1)
  expect(JSON.stringify(scheduled(h)[0])).not.toMatch(/<at>|msteams|Mentions/)
})
