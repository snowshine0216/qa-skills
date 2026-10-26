import { expect, it } from 'vitest'
import { bundle, fields } from '../../biIntake/fixtures.mjs'
import { fixture, DUE, NEXT, occurrences } from './fixtures.mjs'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'
import { createSnapshotStore } from '../../../lib/snapshot/store.mjs'
import { createReminderOccurrenceStore } from '../../../lib/notification/reminder/occurrenceStore.mjs'

const scheduled = (h) => h.posted.filter((payload) => JSON.stringify(payload).includes('unique issues'))
const text = (h) => JSON.stringify(h.posted.at(-1))
const due = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)
const store = (h) => createNotificationSettingsStore({ outputDir: h.outputDir, now: () => DUE })

it.each([[true, true], [true, false], [false, true], [false, false]])(
  'honors shared settings no-progress=%s human-review=%s at the outgoing refresh seam', async (progress, review) => {
    const h = await fixture({ noProgressOnly: false })
    await store(h).update({ expectedRevision: 0, noProgressEnabled: progress, humanReviewEnabled: review })
    const result = (await h.refresh()).notification.reminder
    expect(result.status).toBe(progress || review ? 'delivered' : 'disabled')
    if (progress || review) {
      expect(text(h).includes('No progress ≥14 days')).toBe(progress)
      expect(text(h).includes('Needs AI or human schedule')).toBe(review)
      expect(text(h)).toContain('2 unique issues')
      expect(text(h)).not.toMatch(/<at>|msteams|Mentions/)
    } else expect(scheduled(h)).toHaveLength(0)
    expect((await due(h)).toSorted((a, b) => a.queue.localeCompare(b.queue)).map((item) => [item.queue, item.status])).toEqual([
      ['human-review', review ? 'delivered' : 'cancelled'], ['no-progress', progress ? 'delivered' : 'cancelled'],
    ])
    const restarted = (await h.refresh('2026-11-09T02:00:00.000Z')).notification.reminder
    if (progress || review) expect(restarted.occurrence.status).toBe('delivered')
    expect(scheduled(h)).toHaveLength(progress || review ? 1 : 0)
  },
)

it.each(['noProgressEnabled', 'humanReviewEnabled'])('removes only queued %s and recomputes totals just before sending', async (key) => {
  const h = await fixture({ noProgressOnly: false, bundles: [bundle('BCVE-1'),
    bundle('BCVE-2', { [fields.executiveEscalation.fieldId]: { value: 'Yes' } }),
    bundle('BI-1', { created: '2026-11-08T00:00:00.000Z', updated: '2026-11-08T00:00:00.000Z' })] })
  const original = createSnapshotStore({ outputDir: h.outputDir })
  const snapshotStore = { ...original, write: async (snapshot) => {
    await original.write(snapshot)
    expect(snapshot.noProgress.rows).toHaveLength(2)
    expect(snapshot.humanReview).toHaveLength(2)
    await store(h).update({ expectedRevision: 0, [key]: false })
  } }
  expect((await h.refresh(DUE, { snapshotStore })).notification.reminder.status).toBe('delivered')
  expect(text(h).includes('No progress ≥14 days')).toBe(key !== 'noProgressEnabled')
  expect(text(h).includes('Needs AI or human schedule')).toBe(key !== 'humanReviewEnabled')
  expect(text(h)).toContain('2 unique issues')
  expect((await due(h)).map((item) => item.status).sort()).toEqual(['cancelled', 'delivered'])
  await store(h).update({ expectedRevision: 1, [key]: true })
  await h.refresh('2026-11-09T02:00:00.000Z')
  expect(scheduled(h)).toHaveLength(1)
  await h.refresh(NEXT)
  expect(scheduled(h)).toHaveLength(2)
  expect(text(h)).toContain('Needs AI or human schedule')
  expect(text(h)).toContain('No progress ≥14 days')
})

it('retains successful sibling receipts while retrying only a failed human-review occurrence after restart', async () => {
  const h = await fixture({ noProgressOnly: false })
  const persistence = createReminderOccurrenceStore({ outputDir: h.outputDir })
  let failed = false
  const occurrenceStore = { ...persistence, receipt: async (id, receipt) => {
    if (!failed && id.startsWith('human-review:')) { failed = true; throw new Error('disk temporarily unavailable') }
    return persistence.receipt(id, receipt)
  } }
  expect((await h.refresh(DUE, { occurrenceStore })).notification.reminder.status).toBe('operational_error')
  const first = await due(h)
  expect(first.find((item) => item.queue === 'no-progress')).toMatchObject({ status: 'delivered', attempts: 1 })
  expect(first.find((item) => item.queue === 'human-review')).toMatchObject({ status: 'sending', attempts: 1 })
  expect((await h.refresh('2026-11-09T02:00:00.000Z')).notification.reminder.status).toBe('delivered')
  expect(text(h)).not.toContain('No progress ≥14 days')
  expect(text(h)).toContain('Needs AI or human schedule')
  const retried = await due(h)
  expect(retried.find((item) => item.queue === 'no-progress')).toMatchObject({ attempts: 1, receipts: [{ status: 'success' }] })
  expect(retried.find((item) => item.queue === 'human-review')).toMatchObject({ attempts: 2,
    receipts: [{ status: 'uncertain', reason: 'expired_claim' }, { status: 'success' }] })
})

it('keeps combined uncertainty honest, retries original snapshots, and expires without historical sends', async () => {
  const h = await fixture({ noProgressOnly: false })
  const first = (await h.refresh(DUE, { clients: { postAdaptiveCard: async () => { throw new Error('network timeout') } } })).notification.reminder
  expect(first.occurrences.map((item) => item.status)).toEqual(['uncertain', 'uncertain'])
  const second = (await h.refresh('2026-11-09T02:00:00.000Z')).notification.reminder
  expect(second.occurrences.map((item) => item.snapshotId)).toEqual(first.occurrences.map((item) => item.snapshotId))
  expect(second.occurrences.every((item) => item.attempts === 2 && item.status === 'delivered')).toBe(true)
  await h.refresh('2026-11-24T01:00:00.000Z')
  expect((await occurrences(h)).filter((item) => item.cycleAt === NEXT).map((item) => item.status)).toEqual(['missed', 'missed'])
  expect(scheduled(h)).toHaveLength(1)
})

it('preserves a pre-upgrade uncertain no-progress snapshot and delivers the new sibling independently', async () => {
  const { createNoProgressSnapshot } = await import('../../../lib/snapshot/schema.mjs')
  const h = await fixture({ noProgressOnly: false })
  const projection = (await h.refresh('2026-11-09T00:00:00.000Z')).projection
  const snapshot = createNoProgressSnapshot({ projection, kind: 'reminder' })
  await createSnapshotStore({ outputDir: h.outputDir }).write(snapshot)
  const persistence = createReminderOccurrenceStore({ outputDir: h.outputDir })
  const old = await persistence.ensure({ cycleAt: DUE, snapshotId: snapshot.id, now: DUE })
  await persistence.claim({ id: old.id, enabled: true, now: DUE })
  await persistence.receipt(old.id, { status: 'uncertain', reason: 'network timeout', at: DUE })
  const result = (await h.refresh('2026-11-09T02:00:00.000Z')).notification.reminder
  expect(result.status).toBe('delivered')
  const saved = await due(h)
  expect(saved.find((item) => item.queue === 'no-progress')).toMatchObject({ snapshotId: snapshot.id, attempts: 2, status: 'delivered' })
  expect(saved.find((item) => item.queue === 'human-review')).toMatchObject({ attempts: 1, status: 'delivered' })
  expect(scheduled(h)).toHaveLength(2)
  for (const card of scheduled(h)) {
    const ids = [...JSON.stringify(card).matchAll(/snapshot=([a-f0-9]{64})/g)].map((match) => match[1])
    expect(new Set(ids).size).toBe(1)
  }
})
