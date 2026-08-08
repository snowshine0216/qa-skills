import { replayActivity } from './evaluationReplayModel.mjs'
import { EvaluationError } from './evaluationErrors.mjs'

const active = new Set(['queued', 'running'])
const timestamp = now => now().toISOString()
const combinedFailure = (message, failures) => failures.length === 1
  ? failures[0]
  : new AggregateError(failures, message)
class ReplayBackgroundError extends AggregateError {
  constructor(code, message, failures) {
    const details = failures.map(error => error instanceof Error ? error.message : String(error)).join('; ')
    super(failures, `${message}: ${details}`)
    this.code = code
  }
}
export const replayCleanupError = (runId, error) => new EvaluationError(
  'EVALUATION_REPLAY_CLEANUP_FAILED', 'Unable to release the completed evaluation replay operation lock', {
    statusCode: 409, retryable: true,
    details: { run_id: runId, reason: error instanceof Error ? error.message : String(error) },
  },
)
export const replayResidualFailure = error => error?.code === 'EVALUATION_REPLAY_LEASE_RELEASE_FAILED'
  ? error.errors?.find(failure => [
      'EVALUATION_REPLAY_ACTIVITY_FAILED', 'EVALUATION_REPLAY_TERMINALIZATION_FAILED',
    ].includes(failure?.code)) ?? null
  : null

export const reconcileReplayActivity = async (persistence, persistActivity, job) => {
  if (job.status !== 'completed') return null
  if (!job.activity_pending) return null
  await persistActivity(replayActivity(job))
  const { activity_pending: _activityPending, ...reconciled } = job
  return persistence.saveJob(reconciled)
}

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
      await reconcileReplayActivity(persistence, persistActivity, job)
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

const releaseLease = async release => {
  const failures = []
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try { await release(); return } catch (error) { failures.push(error) }
  }
  throw combinedFailure('Evaluation replay lease release failure after retry', failures)
}

const terminalizeFailure = async ({ persistence, initial, error, now }) => {
  const live = await persistence.getJob(initial.run_id)
  const ended = timestamp(now)
  await persistence.saveJob({
    ...live, status: 'failed', retryable: true,
    error: error instanceof Error ? error.message : String(error),
    ended_at: ended, updated_at: ended,
  })
}

export const createReplayExecutor = ({ persistence, adapter, persistActivity, now }) => async (initial, lease) => {
  const release = leaseReleaser(lease)
  let completionPersisted = false
  let backgroundFailure = null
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
    const completedJob = {
      ...live, ...result, status: 'completed', retryable: false, percent: 100,
      ended_at: ended, updated_at: ended, error: null, activity_pending: true,
    }
    await persistence.saveJob(completedJob)
    completionPersisted = true
    await reconcileReplayActivity(persistence, persistActivity, completedJob)
  } catch (error) {
    if (completionPersisted) {
      backgroundFailure = new ReplayBackgroundError(
        'EVALUATION_REPLAY_ACTIVITY_FAILED', 'Evaluation replay Activity persistence failed', [error],
      )
    }
    else {
      try { await terminalizeFailure({ persistence, initial, error, now }) } catch (terminalError) {
        backgroundFailure = new ReplayBackgroundError(
          'EVALUATION_REPLAY_TERMINALIZATION_FAILED',
          'Evaluation replay failed and terminalization failed', [error, terminalError],
        )
      }
    }
  }
  try { await releaseLease(release) } catch (releaseError) {
    backgroundFailure = new ReplayBackgroundError(
      'EVALUATION_REPLAY_LEASE_RELEASE_FAILED',
      'Evaluation replay background work and lease release failed',
      [backgroundFailure, releaseError].filter(Boolean),
    )
  }
  if (backgroundFailure) throw backgroundFailure
}
