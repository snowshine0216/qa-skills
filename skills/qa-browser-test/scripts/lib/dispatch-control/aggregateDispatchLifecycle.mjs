import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { commitUnit } from '../unit-commit/atomicUnitCommit.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { resolveRecordedSessionOwnerDir } from '../browser-session/sessionOwnerDir.mjs'
import { advanceObjectDispatchLifecycle } from './objectDispatchLifecycle.mjs'
import { advanceClassicDispatchLifecycle, advanceV3DispatchLifecycle } from './v3DispatchLifecycle.mjs'
import { activeStageDispatchRecords } from './recordedStageState.mjs'
import { performLifecycleIntents } from './recordedLifecycleIntent.mjs'
import { readStageDispatches } from './stageDispatchLedger.mjs'
import {
  activePreparedRequests, advancePreparedPool, validatePreparedPoolRecord,
} from './preparedPoolLifecycle.mjs'

async function loadContext(runDir, sessionOwnerDir) {
  const record = await readJson(join(runDir, 'batches', 'prepared_batch.json'), null)
  const events = await readEvents(runDir)
  const activeRequests = record ? activePreparedRequests(record, events) : []
  if (activeRequests.length > 0) validatePreparedPoolRecord(runDir, record, activeRequests)
  const recordsFor = async (stage) => activeStageDispatchRecords(
    await readStageDispatches(runDir, stage), events,
  )
  const recorded = await Promise.all([
    recordsFor('object_creation'), recordsFor('execution_v3'), recordsFor('execution'),
  ])
  const owner = resolveRecordedSessionOwnerDir(
    [...activeRequests, ...recorded.flat()], sessionOwnerDir, 'advance dispatch pool',
  )
  return { record, owner }
}

function mergeLifecycleOutcome(captured, finalized) {
  if (!finalized) return captured
  const transitioned = new Set([...finalized.retries, ...finalized.exhausted])
  const merged = {
    commits: [...captured.commits, ...finalized.commits], retries: finalized.retries,
    exhausted: finalized.exhausted,
    active: captured.active.filter((id) => !transitioned.has(id)),
    termination_required: captured.termination_required,
  }
  Object.defineProperty(merged, 'transition_coordinates', { enumerable: false,
    value: [...(captured.transition_coordinates ?? []), ...(finalized.transition_coordinates ?? [])] })
  return merged
}

const intentsOf = (aggregate) => [
  aggregate.object_creation, aggregate.execution_v3, aggregate.execution_classic,
].flatMap((outcome) => outcome?.external_intents ?? [])

export async function captureAllDispatchLifecycles({
  runDir, observedAt = new Date().toISOString(), laneLimit,
  close = closeAndVerifyGone, commit = commitUnit,
  advanceObjectLifecycle = advanceObjectDispatchLifecycle,
  advanceV3Lifecycle = advanceV3DispatchLifecycle,
  advanceClassicLifecycle = advanceClassicDispatchLifecycle,
  sessionOwnerDir,
}) {
  const { record, owner } = await loadContext(runDir, sessionOwnerDir)
  const shared = { runDir, observedAt, close, commit, sessionOwnerDir: owner,
    lifecyclePhase: 'capture' }
  const objectCreation = await advanceObjectLifecycle(shared)
  const executionV3 = await advanceV3Lifecycle(shared)
  const executionClassic = await advanceClassicLifecycle(shared)
  const prepared = record
    ? await advancePreparedPool({ ...shared, laneLimit, record })
    : null
  const terminationRequired = [objectCreation, executionV3, executionClassic, prepared]
    .flatMap((outcome) => outcome?.termination_required ?? [])
  const result = {
    record, owner, object_creation: objectCreation, execution_v3: executionV3,
    execution_classic: executionClassic, prepared,
    termination_required: terminationRequired,
  }
  Object.defineProperty(result, 'external_intents', { enumerable: false, value: intentsOf(result) })
  return result
}

export async function finalizeAllDispatchLifecycles(input, captured, receipts) {
  if ((captured.external_intents ?? []).length === 0) return captured
  const shared = {
    runDir: input.runDir, observedAt: input.observedAt, close: input.close,
    commit: input.commit, sessionOwnerDir: captured.owner,
    lifecyclePhase: 'finalize', receipts,
  }
  const objectCreation = await (input.advanceObjectLifecycle ?? advanceObjectDispatchLifecycle)({
    ...shared, capturedOutcome: captured.object_creation,
  })
  const executionV3 = await (input.advanceV3Lifecycle ?? advanceV3DispatchLifecycle)({
    ...shared, capturedOutcome: captured.execution_v3,
  })
  const executionClassic = await (input.advanceClassicLifecycle ?? advanceClassicDispatchLifecycle)({
    ...shared, capturedOutcome: captured.execution_classic,
  })
  const partial = { ...captured,
    object_creation: mergeLifecycleOutcome(captured.object_creation, objectCreation),
    execution_v3: mergeLifecycleOutcome(captured.execution_v3, executionV3),
    execution_classic: mergeLifecycleOutcome(captured.execution_classic, executionClassic),
  }
  const terminationRequired = [partial.object_creation, partial.execution_v3,
    partial.execution_classic, partial.prepared].flatMap((outcome) => outcome?.termination_required ?? [])
  return { ...partial, termination_required: terminationRequired }
}

export async function advanceAllDispatchLifecycles(input) {
  const normalized = { ...input, observedAt: input.observedAt ?? new Date().toISOString() }
  const captured = await captureAllDispatchLifecycles(normalized)
  const receipts = await performLifecycleIntents(
    captured.external_intents, input.close ?? closeAndVerifyGone, captured.owner,
  )
  return finalizeAllDispatchLifecycles(normalized, captured, receipts)
}
