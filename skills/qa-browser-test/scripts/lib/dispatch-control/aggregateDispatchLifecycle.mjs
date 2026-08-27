import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { commitUnit } from '../unit-commit/atomicUnitCommit.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { resolveRecordedSessionOwnerDir } from '../browser-session/sessionOwnerDir.mjs'
import { advanceObjectDispatchLifecycle } from './objectDispatchLifecycle.mjs'
import { advanceClassicDispatchLifecycle, advanceV3DispatchLifecycle } from './v3DispatchLifecycle.mjs'
import { activeStageDispatchRecords } from './recordedStageLifecycle.mjs'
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

export async function advanceAllDispatchLifecycles({
  runDir, observedAt = new Date().toISOString(), laneLimit,
  close = closeAndVerifyGone, commit = commitUnit,
  advanceObjectLifecycle = advanceObjectDispatchLifecycle,
  advanceV3Lifecycle = advanceV3DispatchLifecycle,
  advanceClassicLifecycle = advanceClassicDispatchLifecycle,
  sessionOwnerDir,
}) {
  const { record, owner } = await loadContext(runDir, sessionOwnerDir)
  const shared = { runDir, observedAt, close, commit, sessionOwnerDir: owner }
  const objectCreation = await advanceObjectLifecycle(shared)
  const executionV3 = await advanceV3Lifecycle(shared)
  const executionClassic = await advanceClassicLifecycle(shared)
  const prepared = record
    ? await advancePreparedPool({ ...shared, laneLimit, record })
    : null
  const terminationRequired = [objectCreation, executionV3, executionClassic, prepared]
    .flatMap((outcome) => outcome?.termination_required ?? [])
  return {
    record, owner, object_creation: objectCreation, execution_v3: executionV3,
    execution_classic: executionClassic, prepared,
    termination_required: terminationRequired,
  }
}
