import { it, expect } from 'vitest'
import { rmSync } from 'node:fs'
import { readRttSource } from '../../../lib/dashboard/rtt/evidence.mjs'
import { captureRtt } from '../../../lib/dashboard/rtt/capability.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { listRetainedRecords, readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { fixture, observedAt } from './fixtures/provider.mjs'
import { startRequest } from '../sync/fixtures/local.mjs'

const request = { window: calendarRange('2026-10-26', '2026-10-27') }
const read = (f, clock) => readRttSource({ root: f.root, captured: captureRtt(f.rtt), request, rtt: f.rtt, clock })
async function wait(executor) {
  for (let n = 0; n < 100; n++) {
    if (executor.list().every(attempt => !['running', 'queued'].includes(attempt.state))) return executor.list()
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw Error('NOT_SETTLED')
}
it('same immutable replay has fresh local read clocks but identical source, item and envelope identity', async () => {
  const f = fixture()
  let executor
  try {
    const first = await read(f, () => '2026-10-29T01:00:00Z')
    const second = await read(f, () => '2026-10-30T01:00:00Z')
    expect(first.source).toEqual(second.source)
    expect(first.receipt.readAt).not.toBe(second.receipt.readAt)
    expect(first.receipt.observedAt).toBe(observedAt)
    executor = createSyncExecutor({ ...f, sync: { rtt: f.rtt, clock: () => '2026-10-30T01:00:00Z' } })
    executor.start(startRequest({ mutationId: 'first' }))
    await wait(executor)
    executor.start(startRequest({ mutationId: 'second' }))
    const attempts = await wait(executor)
    expect(attempts.map(attempt => attempt.state)).toEqual(['succeeded', 'succeeded'])
    expect(readCalendarEvidence({ dbPath: f.appDbPath }).sources).toHaveLength(1)
    expect(listRetainedRecords({ dbPath: f.appDbPath })[0].sourceRevisions).toHaveLength(1)
  } finally { executor?.close(); rmSync(f.root, { recursive: true, force: true }) }
})
it.each(['site', 'mode', 'package', 'observedAt'])('captured %s scope cannot silently change on execution or retry', async field => {
  const f = fixture()
  try {
    const captured = captureRtt(f.rtt)
    const changed = { ...f.rtt, [field]: field === 'package' ? { ...f.rtt.package, sha256: 'a'.repeat(64) } : 'changed' }
    await expect(readRttSource({ root: f.root, captured, request, rtt: changed })).rejects.toMatchObject({ code: 'RTT_SCOPE_CHANGED' })
  } finally { rmSync(f.root, { recursive: true, force: true }) }
})
