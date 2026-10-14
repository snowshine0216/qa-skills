import { mkdir, utimes } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { assessCommitResult } from '../unit-commit/commitResultValidation.mjs'
import { appendEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { readObjectsManifest, updateEntryStatus, updateObjectStatus } from '../object-provisioning/objectsManifest.mjs'
import { matrixExhaustedResult } from '../object-provisioning/matrixExhaustion.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { readStageDispatches } from './stageDispatchLedger.mjs'
import {
  advanceRecordedStageLifecycle, captureRecordedStageLifecycle, finalizeRecordedStageLifecycle,
} from './recordedStageLifecycle.mjs'
import { activeStageDispatchRecords } from './recordedStageState.mjs'
import { assertManagedRequestOutputPath } from '../unit-commit/unitContainer.mjs'

const stalledReason = () => ({
  code: 'RETRY_EXHAUSTED',
  detail: 'No valid output_path update for 45 minutes across 3 attempts',
})

const objectExhaustedResult = (record) => ({
  object_name: record.unit_id,
  status: 'blocked',
  status_reason: stalledReason(),
  observations: ['Executor exhausted after a Silent-child stall.'],
  errors: [],
})

async function defaultStandaloneUpdate({ runDir, unitId, status, completedAt, statusReason, outputPath, resultPath, generation }) {
  await updateObjectStatus(runDir, (manifest) => updateEntryStatus(manifest, unitId, {
    status, created: status === 'created', errors: [],
    last_attempt_at: completedAt, attempts: generation,
    ...(status === 'created' ? {
      result_path: resultPath ?? outputPath,
      usage_path: `${resultPath ?? outputPath}.usage.json`,
      advisory: [{ field: 'presence_only', value: resultPath ?? outputPath, reason: 'no_live_evidence' }],
    } : {}),
    ...(statusReason ? { status_reason: statusReason } : {}),
  }))
}

async function finishStandalone({ runDir, record, status, completedAt, statusReason, updateStandalone }) {
  await updateStandalone({
    runDir, unitId: record.unit_id, status, completedAt, statusReason,
    outputPath: record.output_path, resultPath: record.result_path, generation: record.generation,
  })
  await appendEvent(runDir, {
    kind: 'object_end', stage: 'object_creation', id: record.unit_id,
    object_name: record.unit_id, attempt: record.generation, status,
    unit_kind: 'standalone_file',
    ...(statusReason ? { status_reason: statusReason } : {}), timestamp: completedAt,
  })
}

async function writeSynthetic(path, result, completedAt) {
  await mkdir(dirname(path), { recursive: true })
  await writeJsonAtomic(path, result)
  const instant = new Date(completedAt)
  await utimes(path, instant, instant)
}

async function defaultCommit(input) {
  const { commitUnit } = await import('../unit-commit/atomicUnitCommit.mjs')
  return commitUnit(input)
}

export async function advanceObjectDispatchLifecycle({
  runDir, observedAt = new Date().toISOString(), records, events,
  close = closeAndVerifyGone, commit = defaultCommit, updateStandalone = defaultStandaloneUpdate,
  sessionOwnerDir, clearScreenshots, lifecyclePhase = 'complete', capturedOutcome, receipts = [],
} = {}) {
  const sourceRecords = records ?? await readStageDispatches(runDir, 'object_creation')
  const sourceEvents = events ?? await readEvents(runDir)
  const objectsManifest = await readObjectsManifest(runDir)
  const activeRecords = activeStageDispatchRecords(sourceRecords, sourceEvents)
  for (const record of activeRecords.filter((entry) => entry.unit_kind !== 'standalone')) {
    assertManagedRequestOutputPath(runDir, 'object', record)
  }
  const observationOptions = (record) => record.unit_kind === 'standalone'
    ? { decode: (text) => text, validate: () => ({ valid: true }) }
    : { validate: (result) => assessCommitResult(result, 'object') }
  const onValid = async (record, observation) => record.unit_kind === 'standalone'
    ? finishStandalone({ runDir, record, status: 'created', completedAt: observation.completedAt, updateStandalone })
    : commit({
      runDir, kind: 'object', unitId: record.unit_id, attempt: record.generation,
      generation: record.generation, parallel: true, outputPath: record.output_path, sessionOwnerDir,
    })
  const onExhausted = async (record, _synthetic, completedAt) => {
    if (record.unit_kind === 'standalone') {
      return finishStandalone({ runDir, record, status: 'blocked', completedAt, statusReason: stalledReason(), updateStandalone })
    }
    const exhausted = matrixExhaustedResult(objectsManifest, record, completedAt)
      ?? objectExhaustedResult(record)
    await writeSynthetic(record.output_path, exhausted, completedAt)
    return commit({
      runDir, kind: 'object', unitId: record.unit_id, attempt: record.generation,
      generation: record.generation, parallel: true, outputPath: record.output_path, sessionOwnerDir,
    })
  }
  const lifecycleInput = {
    runDir, records: sourceRecords, events: sourceEvents, observedAt, sessionOwnerDir,
    observationOptions, close, onValid, onExhausted, clearScreenshots,
  }
  if (lifecyclePhase === 'capture') return captureRecordedStageLifecycle(lifecycleInput)
  if (lifecyclePhase === 'finalize') return finalizeRecordedStageLifecycle({
    ...lifecycleInput, capturedOutcome, receipts,
  })
  return advanceRecordedStageLifecycle(lifecycleInput)
}
