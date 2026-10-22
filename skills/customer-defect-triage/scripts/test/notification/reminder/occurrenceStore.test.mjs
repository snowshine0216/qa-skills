import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createReminderOccurrenceStore } from '../../../lib/notification/reminder/occurrenceStore.mjs'

const roots = []
const output = async () => {
  const path = await mkdtemp(join(tmpdir(), 'reminder-occurrence-'))
  roots.push(path)
  return path
}

afterEach(async () => Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))))

describe('reminder occurrence persistence', () => {
  it('deduplicates by cycle, queue, and channel and records a confirmed receipt', async () => {
    const store = createReminderOccurrenceStore({ outputDir: await output() })
    const input = { cycleAt: '2026-11-09T01:00:00.000Z', snapshotId: 'a'.repeat(64), now: '2026-11-09T01:02:00.000Z' }
    const [first, concurrent] = await Promise.all([store.ensure(input), store.ensure(input)])
    expect(concurrent.id).toBe(first.id)
    const claim = await store.claim({ id: first.id, enabled: true, now: input.now })
    expect(claim.status).toBe('sending')
    expect(await store.claim({ id: first.id, enabled: true, now: input.now })).toMatchObject({ status: 'busy' })
    const saved = await store.receipt(first.id, { status: 'success', at: input.now })
    expect(saved).toMatchObject({ status: 'delivered', attempts: 1 })
    expect((await store.ensure(input)).status).toBe('delivered')
  })

  it('cancels disabled unsent work and preserves uncertainty when cancelling further attempts', async () => {
    const store = createReminderOccurrenceStore({ outputDir: await output() })
    const first = await store.ensure({ cycleAt: '2026-11-09T01:00:00.000Z', snapshotId: null, now: '2026-11-09T01:00:00.000Z' })
    expect(await store.claim({ id: first.id, enabled: false, now: '2026-11-09T01:00:00.000Z' })).toMatchObject({ status: 'cancelled' })
    const second = await store.ensure({ cycleAt: '2026-11-23T01:00:00.000Z', snapshotId: null, now: '2026-11-23T01:00:00.000Z' })
    await store.claim({ id: second.id, enabled: true, now: '2026-11-23T01:00:00.000Z' })
    await store.receipt(second.id, { status: 'uncertain', at: '2026-11-23T01:01:00.000Z' })
    expect(await store.claim({ id: second.id, enabled: false, now: '2026-11-23T01:02:00.000Z' })).toMatchObject({ status: 'cancelled', attempts: 1, receipts: [{ status: 'uncertain' }] })
  })
})

it('expires pending, failed and uncertain cycles while retaining truthful receipts', async () => {
  const store = createReminderOccurrenceStore({ outputDir: await output() })
  const cycles = ['2026-10-26T01:00:00.000Z', '2026-11-09T01:00:00.000Z', '2026-11-23T01:00:00.000Z']
  for (const [index, cycleAt] of cycles.entries()) {
    const item = await store.ensure({ cycleAt, now: cycleAt })
    if (index) {
      await store.claim({ id: item.id, enabled: true, now: cycleAt })
      await store.receipt(item.id, { status: index === 1 ? 'failed' : 'uncertain', at: cycleAt })
    }
    const expired = await store.miss(cycleAt, '2026-12-07T01:00:00.000Z')
    expect(expired.status).toBe('missed')
    expect(expired.attempts).toBe(index ? 1 : 0)
    expect(expired.receipts).toHaveLength(index ? 1 : 0)
  }
})

it.each(['success', 'uncertain'])('records late in-flight %s honestly after cycle expiry', async (status) => {
  const store = createReminderOccurrenceStore({ outputDir: await output() })
  const cycleAt = '2026-11-09T01:00:00.000Z'
  const item = await store.ensure({ cycleAt, now: cycleAt })
  await store.claim({ id: item.id, enabled: true, now: '2026-11-09T15:59:00.000Z' })
  expect(await store.miss(cycleAt, '2026-11-09T16:00:00.000Z')).toMatchObject({
    status: 'missed', receipts: [{ status: 'uncertain', reason: 'cycle_expired_during_send' }],
  })
  expect(await store.receipt(item.id, { status, at: '2026-11-09T16:01:00.000Z' })).toMatchObject({
    status: status === 'success' ? 'delivered' : 'missed', attempts: 1,
  })
  expect((await store.read()).occurrences[0].receipts).toHaveLength(2)
})
