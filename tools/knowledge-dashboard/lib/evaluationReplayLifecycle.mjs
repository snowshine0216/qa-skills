import { replayActivity } from './evaluationReplayModel.mjs'

const active = new Set(['queued', 'running'])
const timestamp = now => now().toISOString()

export const reconcileReplayActivity = (persistActivity, job) => job.status === 'completed'
  ? persistActivity(replayActivity(job))
  : null

export const reconcileReplayStartup = async ({ persistence, lock, now, persistActivity }) => {
  let lockStatus = await lock.inspect()
  if (lockStatus.state === 'stale') {
    const recovery = await lock.reclaimStale()
    lockStatus = recovery.reclaimed
      ? Object.freeze({ owner: null, state: 'absent', reclaimed: true })
      : recovery
  }
  for (const job of await persistence.listJobs()) {
    if (job.status === 'completed') {
      try { await reconcileReplayActivity(persistActivity, job) } catch { /* exact request retry repairs Activity */ }
      continue
    }
    if (!active.has(job.status)) continue
    const liveOwner = ['live', 'unverifiable'].includes(lockStatus.state)
      && lockStatus.owner?.operation_id === job.run_id
    if (liveOwner) continue
    const ended = timestamp(now)
    await persistence.saveJob(Object.freeze({
      ...job, status: 'interrupted', retryable: true, percent: job.percent ?? 0,
      error: 'Evaluation replay interrupted during dashboard restart or owner recovery',
      interruption: Object.freeze({
        reason: lockStatus.reclaimed ? 'stale-operation-owner' : 'operation-owner-missing',
        prior_owner: lockStatus.owner ?? null,
      }),
      ended_at: ended, updated_at: ended,
    }))
  }
}

const leaseReleaser = lease => {
  let released = false
  return async () => {
    if (released) return
    await lease.release()
    released = true
  }
}

export const createReplayExecutor = ({ persistence, adapter, persistActivity, now }) => async (initial, lease) => {
  const release = leaseReleaser(lease)
  try {
    await persistence.saveJob({ ...initial, status: 'running', updated_at: timestamp(now) })
    const update = async patch => {
      const live = await persistence.getJob(initial.run_id)
      const progress = [...live.progress, Object.freeze({ ...patch, at: timestamp(now) })]
      await persistence.saveJob({ ...live, ...patch, status: 'running', progress, updated_at: timestamp(now) })
    }
    const { manifest: _manifest, ...result } = await adapter.execute({ runId: initial.run_id, update })
    const live = await persistence.getJob(initial.run_id)
    const ended = timestamp(now)
    const completed = await persistence.saveJob({
      ...live, ...result, status: 'completed', retryable: false, percent: 100,
      ended_at: ended, updated_at: ended, error: null,
    })
    await release()
    try { await reconcileReplayActivity(persistActivity, completed) } catch { /* exact request retry repairs Activity */ }
  } catch (error) {
    try { await release() } catch { /* final release retries below */ }
    const live = await persistence.getJob(initial.run_id)
    const ended = timestamp(now)
    await persistence.saveJob({
      ...live, status: 'failed', retryable: true,
      error: error instanceof Error ? error.message : String(error),
      ended_at: ended, updated_at: ended,
    })
  } finally { await release() }
}
