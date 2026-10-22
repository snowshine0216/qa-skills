import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { createSnapshotStore } from '../../lib/snapshot/store.mjs'
import { fixture, DUE, occurrences, retainedSnapshot } from '../notification/reminder/fixtures.mjs'

const START = '2026-11-09T15:59:59.000Z'
const EXPIRED = '2026-11-09T16:00:01.000Z'
const scheduled = (h) => h.posted.filter((payload) => JSON.stringify(payload).includes('unique issues'))

it('uses the production clock for refresh start and again at presend when no fixed now is supplied', async () => {
  const h = await fixture({ noProgressOnly: false })
  let current = START
  const snapshots = createSnapshotStore({ outputDir: h.outputDir })
  const snapshotStore = { ...snapshots, write: async (snapshot) => {
    await snapshots.write(snapshot)
    current = EXPIRED
  } }
  const result = await refreshHour({ ...h.options, now: undefined, runId: undefined,
    clock: () => current, snapshotStore })
  expect(result.projection.generatedAt).toBe(START)
  expect(result.notification.reminder.status).toBe('missed')
  expect(scheduled(h)).toHaveLength(0)
  const saved = (await occurrences(h)).filter((item) => item.cycleAt === DUE)
  expect(saved).toHaveLength(2)
  expect(saved.every((item) => item.status === 'missed' && item.updatedAt === EXPIRED)).toBe(true)
})

it('uses the completed-refresh clock for due-cycle eligibility and pins its source counts', async () => {
  const h = await fixture({ noProgressOnly: false })
  const completed = '2026-11-09T01:00:01.000Z'
  let calls = 0
  const clock = () => calls++ === 0 ? '2026-11-09T00:59:59.000Z' : completed
  const result = await refreshHour({ ...h.options, now: undefined, runId: undefined, clock })
  expect(result.projection.generatedAt).toBe('2026-11-09T00:59:59.000Z')
  expect(result.notification.reminder.status).toBe('delivered')
  expect(scheduled(h)).toHaveLength(1)
  expect(JSON.stringify(scheduled(h)[0])).toContain('2 unique issues')
  const saved = (await occurrences(h)).filter((item) => item.cycleAt === DUE)
  expect(saved).toHaveLength(2)
  expect(saved.every((item) => item.status === 'delivered' && item.createdAt === completed
    && item.receipts.at(-1).at === completed && item.snapshotId === saved[0].snapshotId)).toBe(true)
  const snapshot = await retainedSnapshot(h, saved[0].snapshotId)
  expect(snapshot.asOf).toBe(result.projection.generatedAt)
  expect(snapshot.rows).toHaveLength(2)
})

it('records an expired cycle at completed-refresh entry without a catch-up send', async () => {
  const h = await fixture({ noProgressOnly: false })
  let calls = 0
  const clock = () => calls++ === 0 ? START : EXPIRED
  const result = await refreshHour({ ...h.options, now: undefined, runId: undefined, clock })
  expect(result.notification.reminder.status).toBe('idle')
  expect(scheduled(h)).toHaveLength(0)
  const saved = (await occurrences(h)).filter((item) => item.cycleAt === DUE)
  expect(saved).toHaveLength(2)
  expect(saved.every((item) => item.status === 'missed' && item.createdAt === EXPIRED
    && item.updatedAt === EXPIRED)).toBe(true)
})

it('keeps an explicit now deterministic for callers that do not request a live clock', async () => {
  const h = await fixture({ noProgressOnly: false })
  const result = await h.refresh(START)
  expect(result.notification.reminder.status).toBe('delivered')
  const saved = (await occurrences(h)).filter((item) => item.cycleAt === DUE)
  expect(saved.every((item) => item.receipts.at(-1).at === START)).toBe(true)
  expect(scheduled(h)).toHaveLength(1)
})
