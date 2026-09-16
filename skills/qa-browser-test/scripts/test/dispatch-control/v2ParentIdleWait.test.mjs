import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendProgressEvent, readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { advancePreparedPool } from '../../lib/dispatch-control/preparedPoolLifecycle.mjs'

describe('v2 parent idle wait', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  it('v2 pool persists parent_idle_after_spawn when eligible work sat idle', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-v2-parent-idle-'))
    const unitId = 'scenario-01'
    const now = '2026-09-11T00:33:59.899Z'
    await appendProgressEvent(runDir, {
      stage: 'execution', attempt: 1, resume_count: 1, timestamp: '2026-09-11T00:17:59.899Z',
    })
    await advancePreparedPool({
      runDir, observedAt: now, laneLimit: 1,
      record: {
        lane_mode: 'serial', session_owner_dir: join(runDir, 'owner'),
        requests: [{ unit_id: unitId, generation: 1, unit: { id: unitId } }],
      },
      close: async () => ({ ok: true, gone: true }),
      commit: async () => {},
      sessionOwnerDir: join(runDir, 'owner'),
    })
    const waits = (await readEvents(runDir)).filter((event) => event.kind === 'scheduler_wait')
    expect(waits).toEqual([expect.objectContaining({
      kind: 'scheduler_wait',
      reason: 'parent_idle_after_spawn',
      eligible_unit_ids: [unitId],
    })])
  })
})
