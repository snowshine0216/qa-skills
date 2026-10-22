import { expect, it } from 'vitest'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { createSnapshotStore } from '../../lib/snapshot/store.mjs'
import { fixture, DUE, occurrences } from '../notification/reminder/fixtures.mjs'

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

it('keeps an explicit now deterministic for callers that do not request a live clock', async () => {
  const h = await fixture({ noProgressOnly: false })
  const result = await h.refresh(START)
  expect(result.notification.reminder.status).toBe('delivered')
  const saved = (await occurrences(h)).filter((item) => item.cycleAt === DUE)
  expect(saved.every((item) => item.receipts.at(-1).at === START)).toBe(true)
  expect(scheduled(h)).toHaveLength(1)
})
