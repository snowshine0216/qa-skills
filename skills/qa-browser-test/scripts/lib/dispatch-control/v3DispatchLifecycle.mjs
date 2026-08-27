import { mkdir, utimes } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { assessCommitResult } from '../unit-commit/commitResultValidation.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { closeAndVerifyGone } from '../browser-session/laneRecovery.mjs'
import { readStageDispatches } from './stageDispatchLedger.mjs'
import { activeStageDispatchRecords, advanceRecordedStageLifecycle } from './recordedStageLifecycle.mjs'
import { assertManagedRequestOutputPath } from '../unit-commit/unitContainer.mjs'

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
} = {}) {
  const sourceRecords = records ?? await readStageDispatches(runDir, ledgerStage)
  const sourceEvents = events ?? await readEvents(runDir)
  for (const record of activeStageDispatchRecords(sourceRecords, sourceEvents)) {
    assertManagedRequestOutputPath(runDir, 'scenario', record)
  }
  const onValid = (record) => commit({
    runDir, kind: 'scenario', unitId: record.unit_id,
    attempt: record.generation, generation: record.generation,
    parallel: true, outputPath: record.output_path, sessionOwnerDir,
  })
  const onExhausted = async (record, syntheticResult, completedAt) => {
    await writeSynthetic(record.output_path, syntheticResult, completedAt)
    return onValid(record)
  }
  return advanceRecordedStageLifecycle({
    runDir, records: sourceRecords, events: sourceEvents, observedAt, sessionOwnerDir,
    observationOptions: () => ({ validate: (result) => assessCommitResult(result, 'scenario') }),
    close, onValid, onExhausted,
  })
}

export function advanceV3DispatchLifecycle(input = {}) {
  return advanceScenarioDispatchLifecycle({ ...input, ledgerStage: 'execution_v3' })
}

export function advanceClassicDispatchLifecycle(input = {}) {
  return advanceScenarioDispatchLifecycle({ ...input, ledgerStage: 'execution' })
}
