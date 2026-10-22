import { expect, it } from 'vitest'
import { fixture, DUE, occurrences } from './fixtures.mjs'
import { createSnapshotStore } from '../../../lib/snapshot/store.mjs'
import { createNotificationSettingsStore } from '../../../lib/notification/reminder/settingsStore.mjs'
import { createReminderOccurrenceStore } from '../../../lib/notification/reminder/occurrenceStore.mjs'
import { readFile } from 'node:fs/promises'
import { buildAdaptiveCardPayload } from '../../../../../../lib/teams/client.mjs'

const START = '2026-11-09T15:59:59.000Z'
const EXPIRED = '2026-11-09T16:00:01.000Z'
const scheduled = (h) => h.posted.filter((payload) => JSON.stringify(payload).includes('unique issues'))
const due = async (h) => (await occurrences(h)).filter((item) => item.cycleAt === DUE)

it('misses both unsent claims when snapshot publication crosses local Monday midnight', async () => {
  const h = await fixture({ noProgressOnly: false })
  let current = START
  const snapshots = createSnapshotStore({ outputDir: h.outputDir })
  const snapshotStore = { ...snapshots, write: async (snapshot) => {
    await snapshots.write(snapshot)
    current = EXPIRED
  } }
  const result = await h.refresh(START, { snapshotStore, clock: () => current })
  expect(scheduled(h)).toHaveLength(0)
  expect(result.notification.reminder.status).toBe('missed')
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  expect(saved.every((item) => item.status === 'missed' && item.claimUntil === null)).toBe(true)
  for (const item of saved) expect(item.receipts).toEqual([
    { status: 'missed', reason: 'cycle_expired_before_send', sent: false, at: EXPIRED },
  ])
  await h.refresh('2026-11-10T01:00:00.000Z')
  expect(await due(h)).toEqual(saved)
  expect(scheduled(h)).toHaveLength(0)
})

it('rechecks expiry after the final saved-settings read has awaited filesystem work', async () => {
  const h = await fixture({ noProgressOnly: false })
  let current = START
  const settings = createNotificationSettingsStore({ outputDir: h.outputDir, now: () => START })
  await settings.update({ expectedRevision: 0, noProgressEnabled: true })
  const settingsStore = createNotificationSettingsStore({ outputDir: h.outputDir, io: {
    readFile: async (...args) => {
      const saved = await readFile(...args)
      if ((await due(h)).some((item) => item.status === 'sending')) current = EXPIRED
      return saved
    },
  } })
  const result = await h.refresh(START, { settingsStore, clock: () => current })
  expect(current).toBe(EXPIRED)
  expect(scheduled(h)).toHaveLength(0)
  expect(result.notification.reminder.status).toBe('missed')
  expect((await due(h)).every((item) => item.receipts.at(-1).at === EXPIRED
    && item.receipts.at(-1).reason === 'cycle_expired_before_send')).toBe(true)
})

it.each(['success', 'uncertain'])('timestamps in-flight %s at completion after midnight', async (outcome) => {
  const h = await fixture({ noProgressOnly: false })
  let current = START
  const clients = { postAdaptiveCard: async (_url, body, actions, mentions) => {
    if (!JSON.stringify(body).includes('unique issues')) return
    expect(current).toBe(START)
    h.posted.push(buildAdaptiveCardPayload(body, actions, mentions))
    current = EXPIRED
    const persistence = createReminderOccurrenceStore({ outputDir: h.outputDir })
    for (const queue of ['no-progress', 'human-review']) await persistence.miss(DUE, current, queue)
    if (outcome === 'uncertain') throw new Error('network timeout')
  } }
  await h.refresh(START, { clients, clock: () => current })
  const saved = await due(h)
  expect(saved).toHaveLength(2)
  for (const item of saved) {
    expect(item.status).toBe(outcome === 'success' ? 'delivered' : 'missed')
    expect(item.receipts).toHaveLength(2)
    expect(item.receipts[0]).toMatchObject({ status: 'uncertain', reason: 'cycle_expired_during_send', at: EXPIRED })
    expect(item.receipts[1]).toMatchObject({ status: outcome, at: EXPIRED, sent: outcome === 'success' })
  }
  await h.refresh('2026-11-10T01:00:00.000Z')
  expect(scheduled(h)).toHaveLength(1)
  expect(await due(h)).toEqual(saved)
})
