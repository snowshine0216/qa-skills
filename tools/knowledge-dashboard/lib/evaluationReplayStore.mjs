import { join } from 'node:path'
import { EvaluationError } from './evaluationErrors.mjs'
import {
  createReplayExecutor,
  reconcileReplayActivity,
  reconcileReplayStartup,
} from './evaluationReplayLifecycle.mjs'
import {
  createReplayJob,
  defaultReplayIdentity,
  normalizeReplayRequest,
  normalizeRetryRequest,
  operationBusy,
  requestEffect,
  sameRequestEffect,
} from './evaluationReplayModel.mjs'
import { createReplayPersistence } from './evaluationReplayPersistence.mjs'
import { createProcessMutex } from './processMutex.mjs'
import { createSyncOperationLock, OperationLockBusyError } from './syncOperationLock.mjs'

const persistenceError = error => error instanceof EvaluationError
  ? error
  : new EvaluationError('EVALUATION_PERSISTENCE_FAILED', 'Unable to persist evaluation replay', {
      details: { reason: error instanceof Error ? error.message : String(error) },
    })
const requestConflict = requestId => new EvaluationError(
  'EVALUATION_REQUEST_ID_REUSED', 'Evaluation replay request ID already exists with different input', {
    statusCode: 409, details: { request_id: requestId },
  },
)
const notRetryable = job => new EvaluationError(
  'REPLAY_NOT_RETRYABLE', `Evaluation replay "${job.run_id}" is not retryable`, {
    statusCode: 422, details: { run_id: job.run_id, status: job.status },
  },
)
const timestamp = now => now().toISOString()
const track = (executions, promise) => {
  executions.add(promise)
  void promise.finally(() => executions.delete(promise))
}

export async function createEvaluationReplayStore({
  roots, adapter, operationLock, persistActivity = async () => null,
  identity = defaultReplayIdentity, now = () => new Date(),
}) {
  const persistence = await createReplayPersistence(roots.stateRoot)
  const lock = operationLock ?? createSyncOperationLock({ syncRoot: roots.stateRoot })
  const mutex = createProcessMutex(persistence.root, 'evaluation-replay-submit', {
    operationType: 'evaluation-replay.submit', busyLabel: 'Evaluation replay submission',
  })
  const executions = new Set()
  await reconcileReplayStartup({ persistence, lock, now, persistActivity })

  const execute = createReplayExecutor({ persistence, adapter, persistActivity, now })

  const existingRequest = async (input, effect) => {
    let record = await persistence.getRequest(input.request_id)
    if (!record) {
      const matchingJobs = (await persistence.listJobs()).filter(job => job.request_id === input.request_id)
      if (!matchingJobs.length) return null
      if (matchingJobs.length > 1) throw persistenceError(new Error('Replay request maps to multiple durable jobs'))
      const [recovered] = matchingJobs
      record = {
        schema_version: 1,
        request_id: input.request_id,
        effect: requestEffect(recovered.retry_of
          ? { request_id: recovered.request_id, retry_of: recovered.retry_of }
          : recovered),
        run_id: recovered.run_id,
      }
      await persistence.saveRequest(record)
    }
    if (!sameRequestEffect(record.effect, effect)) throw requestConflict(input.request_id)
    const job = await persistence.getJob(record.run_id)
    await reconcileReplayActivity(persistActivity, job)
    return Object.freeze({ disposition: 'existing', job })
  }
  const acquireLease = async runId => {
    try { return await lock.acquire({ runId, mode: 'start', operation: 'evaluation-replay' }) } catch (error) {
      if (error instanceof OperationLockBusyError || error?.owner) throw operationBusy(error.owner)
      throw error
    }
  }
  const persistCreated = async ({ input, effect, runId, prepared, lease }) => {
    try {
      const created = timestamp(now)
      const job = createReplayJob({
        runId, manifest: prepared.manifest,
        outputPath: join(roots.evaluationRoot, runId), createdAt: created,
      })
      await persistence.saveJob(job)
      await persistence.saveRequest({ schema_version: 1, request_id: input.request_id, effect, run_id: runId })
      track(executions, execute(job, lease))
      return Object.freeze({ disposition: 'created', job })
    } catch (error) {
      await lease.release()
      throw persistenceError(error)
    }
  }
  const submit = body => mutex.run(async () => {
    const input = normalizeReplayRequest(body)
    const effect = requestEffect(input)
    const existing = await existingRequest(input, effect)
    if (existing) return existing
    const source = await adapter.resolve(input)
    const runId = identity({ suite: source.suite, now })
    const lease = await acquireLease(runId)
    try {
      const prepared = await adapter.prepare({
        runId, requestId: input.request_id, request: input, source,
      })
      return persistCreated({ input, effect, runId, prepared, lease })
    } catch (error) { await lease.release(); throw persistenceError(error) }
  })
  const retry = (runId, body) => mutex.run(async () => {
    const input = normalizeRetryRequest(runId, body)
    const effect = requestEffect(input)
    const existing = await existingRequest(input, effect)
    if (existing) return existing
    const prior = await persistence.getJob(runId)
    if (!prior.retryable || !['failed', 'interrupted'].includes(prior.status)) throw notRetryable(prior)
    const nextRunId = identity({ suite: prior.suite, now })
    const lease = await acquireLease(nextRunId)
    try {
      const prepared = await adapter.prepareRetry({
        runId: nextRunId, requestId: input.request_id, retryOf: prior.run_id,
      })
      return persistCreated({ input, effect, runId: nextRunId, prepared, lease })
    } catch (error) { await lease.release(); throw persistenceError(error) }
  })
  return Object.freeze({
    submit, retry,
    get: persistence.getJob,
    list: persistence.listJobs,
    waitForIdle: () => Promise.all([...executions]),
  })
}
