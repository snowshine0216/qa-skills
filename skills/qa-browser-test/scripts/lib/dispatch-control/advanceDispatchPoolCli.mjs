import { join } from 'node:path'
import { utimes } from 'node:fs/promises'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readEvents, appendEvent } from '../unit-commit/eventsLogger.mjs'
import { assessCommitResult } from '../unit-commit/commitResultValidation.mjs'
import { commitUnit } from '../unit-commit/atomicUnitCommit.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { deriveSessionName } from '../browser-session/sessionName.mjs'
import { prepBatch } from '../batch/prepBatch.mjs'
import { dispatchBatch } from '../batch/dispatchBatch.mjs'
import { validatePreparedBatch } from '../batch/preparedBatch.mjs'
import { observeOutput } from './outputObservation.mjs'
import { advanceDispatchPool } from './advanceDispatchPool.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { advanceObjectDispatchLifecycle } from './objectDispatchLifecycle.mjs'
import { advanceV3DispatchLifecycle } from './v3DispatchLifecycle.mjs'
import { activeStageDispatchRecords } from './recordedStageLifecycle.mjs'
import { resumeStagePools as resumeStagePoolsDefault } from './stagePoolResume.mjs'
import { assertManagedRequestOutputPath } from '../unit-commit/unitContainer.mjs'

function assertPreparedRequestPaths(runDir, requests) {
  for (const request of requests) assertManagedRequestOutputPath(runDir, 'scenario', request)
}

function validatePreparedPoolRecord(runDir, record, activeRequests) {
  validatePreparedBatch(record)
  assertPreparedRequestPaths(runDir, activeRequests)
}

function activePreparedRequests(record, events) {
  const requests = Array.isArray(record?.requests) ? record.requests : []
  return activeStageDispatchRecords(requests.map((request) => ({
    ...request, stage: 'execution', unit_kind: 'scenario', unit_id: request.unit_id,
  })), events)
}

async function observeRequests(requests, events, observedAt) {
  const starts = new Map(events.filter((event) => event.kind === 'scenario_start').map((event) => [event.id, event]))
  const observations = {}
  for (const request of requests) {
    const started = starts.get(request.unit_id)
    if (!started) continue
    observations[request.unit_id] = await observeOutput({
      outputPath: request.output_path,
      dispatchedAt: started.timestamp,
      observedAt,
      fenceByDispatch: true,
      validate: (result) => assessCommitResult(result, 'scenario'),
    })
  }
  return observations
}

async function closeStalled({ runDir, requests, actions, close, observedAt }) {
  const requestById = new Map(requests.map((request) => [request.unit_id, request]))
  for (const action of actions) {
    const request = requestById.get(action.unit_id)
    const session = request.lane ?? deriveSessionName(runDir)
    const closed = await close({ session })
    if (!closed.ok || !closed.gone) {
      const error = new Error(`SESSION_NOT_GONE: ${session} must be verified gone before retry`)
      error.code = 'SESSION_NOT_GONE'
      throw error
    }
    await appendEvent(runDir, {
      kind: 'scenario_attempt_stalled', stage: 'execution', id: action.unit_id,
      scenario_id: action.unit_id, attempt: request.generation, timestamp: observedAt,
    })
  }
}

async function commitValid(runDir, requests, commits, commit) {
  const requestById = new Map(requests.map((request) => [request.unit_id, request]))
  for (const action of commits) {
    const request = requestById.get(action.unit_id)
    await commit({
      runDir, kind: 'scenario', unitId: action.unit_id,
      attempt: request.generation, generation: request.generation,
      parallel: true, outputPath: request.output_path,
    })
  }
}

async function commitExhausted(runDir, requests, exhausted, commit, observedAt) {
  const requestById = new Map(requests.map((request) => [request.unit_id, request]))
  for (const action of exhausted) {
    const request = requestById.get(action.unit_id)
    await writeJsonAtomic(request.output_path, action.syntheticResult)
    const stallInstant = new Date(observedAt)
    await utimes(request.output_path, stallInstant, stallInstant)
    await commit({
      runDir, kind: 'scenario', unitId: action.unit_id,
      attempt: request.generation, generation: request.generation,
      parallel: true, outputPath: request.output_path,
    })
  }
}

async function advancePreparedPool({ runDir, observedAt, laneLimit, record, close, commit, prepare, dispatch }) {
  const events = await readEvents(runDir)
  const observations = await observeRequests(record.requests, events, observedAt)
  const configuredLimit = record.lane_mode === 'parallel'
    ? resolveLaneCount(mergeConfig(process.env, loadDotenv()))
    : 1
  const decision = advanceDispatchPool({
    requests: record.requests, events, observations,
    laneLimit: laneLimit ?? configuredLimit,
  })

  await commitValid(runDir, record.requests, decision.commits, commit)
  await closeStalled({
    runDir, requests: record.requests,
    actions: [...decision.retries, ...decision.exhausted], close, observedAt,
  })
  await commitExhausted(runDir, record.requests, decision.exhausted, commit, observedAt)
  const prepared = await prepare({ runDir })
  const launched = await dispatch({ runDir })
  return { ...decision, prepared: prepared.record, manifest_path: launched.manifest_path ?? null }
}

export async function advanceDispatchPoolOnDisk({
  runDir, observedAt = new Date().toISOString(), laneLimit,
  close = closeAndVerifyGone, commit = commitUnit, prepare = prepBatch, dispatch = dispatchBatch,
  advanceObjectLifecycle = advanceObjectDispatchLifecycle,
  advanceV3Lifecycle = advanceV3DispatchLifecycle,
  resumeStagePools = resumeStagePoolsDefault,
}) {
  const record = await readJson(join(runDir, 'batches', 'prepared_batch.json'), null)
  const events = record ? await readEvents(runDir) : []
  const activeRequests = record ? activePreparedRequests(record, events) : []
  if (activeRequests.length > 0) {
    validatePreparedPoolRecord(runDir, record, activeRequests)
  }
  const objectCreation = await advanceObjectLifecycle({ runDir, observedAt, close, commit })
  const executionV3 = await advanceV3Lifecycle({ runDir, observedAt, close, commit })
  const resumed = await resumeStagePools({ runDir, objectCreation, executionV3 })
  if (!record || resumed.handled) return { object_creation: objectCreation, execution_v3: executionV3, prepared: null, ...resumed }
  const legacy = await advancePreparedPool({
    runDir, observedAt, laneLimit, record, close, commit, prepare, dispatch,
  })
  return { ...legacy, object_creation: objectCreation, execution_v3: executionV3 }
}

export async function runAdvanceDispatchPoolCli({ runDir } = {}) {
  if (!runDir) {
    console.error('Usage: runStage.mjs advance-dispatch-pool <runDir>')
    process.exit(1)
  }
  try {
    console.log(JSON.stringify(await advanceDispatchPoolOnDisk({ runDir }), null, 2))
  } catch (error) {
    console.error(`advance-dispatch-pool: ${error.message}`)
    process.exit(2)
  }
}
