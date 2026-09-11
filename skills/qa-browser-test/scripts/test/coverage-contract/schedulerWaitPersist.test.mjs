import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import {
  persistClassifiedWait,
  persistIdleWait,
  persistTerminationWait,
} from '../../lib/coverage-contract/schedulerWaitPersist.mjs'

describe('schedulerWaitPersist', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-wait-persist-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('persists a no-launch wait record', async () => {
    await persistClassifiedWait(runDir, {
      reason: 'awaiting_inflight',
      eligible_unit_ids: [],
      launched_unit_ids: [],
    }, '2026-09-11T00:33:59.899Z')
    const events = await readEvents(runDir)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      kind: 'scheduler_wait',
      reason: 'awaiting_inflight',
      at: '2026-09-11T00:33:59.899Z',
    })
  })

  it('skips launched ticks that are not parent idle', async () => {
    await persistClassifiedWait(runDir, {
      reason: 'launched',
      eligible_unit_ids: ['a'],
      launched_unit_ids: ['a'],
    }, '2026-09-11T00:33:59.899Z')
    expect(await readEvents(runDir)).toEqual([])
  })

  it('persists parent_idle_after_spawn even when this tick launches', async () => {
    await persistClassifiedWait(runDir, {
      reason: 'parent_idle_after_spawn',
      eligible_unit_ids: ['a'],
      launched_unit_ids: ['a'],
    }, '2026-09-11T00:33:59.899Z')
    expect((await readEvents(runDir))[0].reason).toBe('parent_idle_after_spawn')
  })

  it('maps a running idle classification to awaiting_inflight', async () => {
    await persistIdleWait(runDir, { kind: 'awaiting-inflight', units: ['a:master'] }, {
      now: '2026-09-11T00:33:59.899Z',
    })
    expect((await readEvents(runDir))[0].reason).toBe('awaiting_inflight')
  })

  it('persists termination_fence without throwing', async () => {
    await persistTerminationWait(runDir, { now: '2026-09-11T00:33:59.899Z' })
    expect((await readEvents(runDir))[0].reason).toBe('termination_fence')
  })
})
