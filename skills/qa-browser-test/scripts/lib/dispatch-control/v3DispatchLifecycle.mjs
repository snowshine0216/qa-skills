import { mkdir, utimes } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { assessCommitResult } from '../unit-commit/commitResultValidation.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { readStageDispatches } from './stageDispatchLedger.mjs'
import {
  advanceRecordedStageLifecycle, captureRecordedStageLifecycle, finalizeRecordedStageLifecycle,
} from './recordedStageLifecycle.mjs'
import { activeStageDispatchRecords } from './recordedStageState.mjs'
import { assertManagedRequestOutputPath } from '../unit-commit/unitContainer.mjs'
import { commitAuxiliaryResult } from '../execution-control/auxiliaryCommit.mjs'
import { assertKnownAuxiliary } from '../execution-control/auxiliaryLifecycle.mjs'

const auxiliaryValidation = (result) => ({
  valid: result?.schema_version === 'qbt-auxiliary-result/v1',
})

async function commitRecorded(runDir, record, sessionOwnerDir) {
  if (record.unit_kind === 'auxiliary') {
    return commitAuxiliaryResult({ runDir, auxId: record.unit_id, generation: record.generation,
      resultFile: record.output_path, sessionOwnerDir })
  }
  return defaultCommit({ runDir, kind: 'scenario', unitId: record.unit_id,
    attempt: record.generation, generation: record.generation,
    parallel: true, outputPath: record.output_path, sessionOwnerDir })
}

async function exhaustedAuxiliary(runDir, record, completedAt, sessionOwnerDir) {
  const manifest = await assertKnownAuxiliary(runDir, record.unit_id)
  await writeSynthetic(record.output_path, {
    schema_version: 'qbt-auxiliary-result/v1', run_id: manifest.run_id, aux_id: record.unit_id,
    generation: record.generation, proposal_digest: manifest.proposal_digest, scope: manifest.scope,
    reset_epoch: manifest.reset_epoch, outcome: 'budget_exhausted', observations: [],
    evidence_refs: [], started_at: completedAt, finished_at: completedAt, active_seconds: null,
    active_seconds_provenance: 'unavailable', usage: null, usage_provenance: 'unavailable',
  }, completedAt)
  return commitRecorded(runDir, record, sessionOwnerDir)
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

async function advanceScenarioDispatchLifecycle({
  runDir, observedAt = new Date().toISOString(), records, events,
  close = closeAndVerifyGone, commit = defaultCommit, sessionOwnerDir, ledgerStage,
  lifecyclePhase = 'complete', capturedOutcome, receipts = [],
} = {}) {
  const sourceRecords = records ?? await readStageDispatches(runDir, ledgerStage)
  const sourceEvents = events ?? await readEvents(runDir)
  for (const record of activeStageDispatchRecords(sourceRecords, sourceEvents)) {
    assertManagedRequestOutputPath(runDir,
      record.unit_kind === 'auxiliary' ? 'auxiliary' : 'scenario', record)
  }
  const onValid = (record) => record.unit_kind === 'auxiliary'
    ? commitRecorded(runDir, record, sessionOwnerDir)
    : commit({ runDir, kind: 'scenario', unitId: record.unit_id,
      attempt: record.generation, generation: record.generation,
      parallel: true, outputPath: record.output_path, sessionOwnerDir })
  const onExhausted = async (record, syntheticResult, completedAt) => {
    if (record.unit_kind === 'auxiliary') {
      return exhaustedAuxiliary(runDir, record, completedAt, sessionOwnerDir)
    }
    await writeSynthetic(record.output_path, syntheticResult, completedAt)
    return onValid(record)
  }
  const lifecycleInput = {
    runDir, records: sourceRecords, events: sourceEvents, observedAt, sessionOwnerDir,
    observationOptions: (record) => ({ validate: record.unit_kind === 'auxiliary'
      ? auxiliaryValidation : (result) => assessCommitResult(result, 'scenario') }),
    close, onValid, onExhausted,
  }
  if (lifecyclePhase === 'capture') return captureRecordedStageLifecycle(lifecycleInput)
  if (lifecyclePhase === 'finalize') return finalizeRecordedStageLifecycle({
    ...lifecycleInput, capturedOutcome, receipts,
  })
  return advanceRecordedStageLifecycle(lifecycleInput)
}

export function advanceV3DispatchLifecycle(input = {}) {
  return advanceScenarioDispatchLifecycle({ ...input, ledgerStage: 'execution_v3' })
}

export function advanceClassicDispatchLifecycle(input = {}) {
  return advanceScenarioDispatchLifecycle({ ...input, ledgerStage: 'execution' })
}
