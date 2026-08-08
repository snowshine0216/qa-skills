import { describe, expect, it, vi } from 'vitest'
import { createReplayExecutor, reconcileReplayActivity, reconcileReplayStartup } from '../lib/evaluationReplayLifecycle.mjs'

describe('evaluation replay lifecycle', () => {
  it('skips completed replay activity persistence when activity is already committed', async () => {
    const persistence = { saveJob: vi.fn() }
    const replay = {
      status: 'completed',
      run_id: 'eval-phase0-r1',
      activity_pending: false,
      percent: 100,
    }
    await expect(reconcileReplayActivity(persistence, async () => { throw new Error('unexpected activity append') }, replay)).resolves.toBeNull()
    expect(persistence.saveJob).not.toHaveBeenCalled()
  })

  it('persists replay activity and clears the pending flag when activity is still pending', async () => {
    const persisted = {}
    const persistence = {
      saveJob: vi.fn(async job => {
        Object.assign(persisted, job)
      }),
    }
    const replay = {
      status: 'completed',
      run_id: 'eval-phase0-r2',
      activity_pending: true,
      percent: 100,
    }
    const activity = vi.fn()

    await reconcileReplayActivity(persistence, activity, replay)
    expect(activity).toHaveBeenCalledWith(expect.objectContaining({ event_id: 'journey:evaluation-replay:eval-phase0-r2' }))
    expect(persisted).toMatchObject({
      status: 'completed',
      run_id: 'eval-phase0-r2',
      percent: 100,
    })
    expect(persisted).not.toHaveProperty('activity_pending')
  })

  it('replays startup without processing non-completed jobs', async () => {
    const lock = {
      inspect: vi.fn(async () => ({ state: 'absent', owner: null })),
      reclaimStale: vi.fn(),
    }
    const persistence = {
      listJobs: vi.fn(async () => [{
        run_id: 'eval-running', status: 'running', percent: 0, targets: [],
      }, {
        run_id: 'eval-complete', status: 'completed', percent: 100, activity_pending: false,
      }]),
      saveJob: vi.fn(),
    }
    const persistActivity = vi.fn()
    await reconcileReplayStartup({ persistence, lock, now: () => new Date(), persistActivity })
    expect(persistActivity).not.toHaveBeenCalled()
    expect(persistence.saveJob).toHaveBeenCalled()
  })

  it('creates replay executors for external integration', () => {
    expect(createReplayExecutor).toBeTypeOf('function')
  })
})
