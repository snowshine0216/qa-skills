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
import { createProcessMutex } from '../../../lib/processMutex.mjs'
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
const track = (executions, failures, runId, promise) => {
  let observed
  observed = promise.then(
    () => executions.delete(observed),
    error => { failures.set(runId, error); executions.delete(observed) },
  )
  executions.add(observed)
}

export async function createEvaluationReplayStore({
  roots, adapter, operationLock, persistActivity = async () => null,
  identity = defaultReplayIdentity, now = () => new Date(),
  afterJobPersisted = async () => {},
}) {
  const persistence = await createReplayPersistence(roots.stateRoot, { readInput: adapter.readInput })
  const lock = operationLock ?? createSyncOperationLock({ syncRoot: roots.stateRoot })
  const mutex = createProcessMutex(persistence.root, 'evaluation-replay-submit', {
    operationType: 'evaluation-replay.submit', busyLabel: 'Evaluation replay submission',
  })
  const executions = new Set()
  const executionFailures = new Map()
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
    if (job.request_id !== record.request_id) {
      throw persistenceError(new Error('Replay request journal does not match its durable job request'))
    }
    const jobEffect = requestEffect(job.retry_of
      ? { request_id: job.request_id, retry_of: job.retry_of }
      : job)
    if (job.run_id !== record.run_id || !sameRequestEffect(jobEffect, record.effect)) {
      throw persistenceError(new Error('Replay request journal effect does not match its durable job'))
    }
    await reconcileReplayActivity(persistActivity, job)
    if (executionFailures.get(job.run_id)?.code === 'EVALUATION_REPLAY_ACTIVITY_FAILED') {
      executionFailures.delete(job.run_id)
    }
    return Object.freeze({ disposition: 'existing', job })
  }
  const acquireLease = async runId => {
    try { return await lock.acquire({ runId, mode: 'start', operation: 'evaluation-replay' }) } catch (error) {
      if (error instanceof OperationLockBusyError || error?.owner) throw operationBusy(error.owner)
      throw error
    }
  }
  const persistCreated = async ({ input, effect, runId, prepared, lease }) => {
    let job
    let durableJob = false
    try {
      const created = timestamp(now)
      job = createReplayJob({
        runId, manifest: prepared.manifest,
        outputPath: join(roots.evaluationRoot, runId), createdAt: created,
      })
      await persistence.saveJob(job)
      durableJob = true
      await afterJobPersisted({ job })
      await persistence.saveRequest({ schema_version: 1, request_id: input.request_id, effect, run_id: runId })
      track(executions, executionFailures, job.run_id, execute(job, lease))
      return Object.freeze({ disposition: 'created', job })
    } catch (error) {
      let failure = error
      if (durableJob) {
        const ended = timestamp(now)
        try {
          await persistence.saveJob(Object.freeze({
            ...job, status: 'failed', retryable: true,
            error: error instanceof Error ? error.message : String(error),
            ended_at: ended, updated_at: ended,
          }))
        } catch (terminalError) {
          failure = new Error(`Replay request journal failed and job terminalization failed: ${terminalError.message}`, { cause: error })
        }
      }
      try { await lease.release() } catch (releaseError) {
        failure = new Error(`${failure.message}; operation lease release failed: ${releaseError.message}`, { cause: failure })
      }
      throw persistenceError(failure)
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
    let prepared
    try {
      prepared = await adapter.prepare({
        runId, requestId: input.request_id, request: input, source,
      })
    } catch (error) { await lease.release(); throw persistenceError(error) }
    return persistCreated({ input, effect, runId, prepared, lease })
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
    let prepared
    try {
      prepared = await adapter.prepareRetry({
        runId: nextRunId, requestId: input.request_id, retryOf: prior.run_id,
      })
    } catch (error) { await lease.release(); throw persistenceError(error) }
    return persistCreated({ input, effect, runId: nextRunId, prepared, lease })
  })
  const waitForIdle = async () => {
    await Promise.all([...executions])
    const failures = [...executionFailures.values()]
    if (failures.length === 1) throw failures[0]
    if (failures.length > 1) throw new AggregateError(failures, 'Evaluation replay background executions failed')
  }
  return Object.freeze({
    submit, retry,
    get: persistence.getJob,
    list: persistence.listJobs,
    waitForIdle,
  })
}
