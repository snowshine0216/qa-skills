// skills/qa-browser-test/scripts/lib/object-provisioning/objectCreationStage.mjs
// Slice 2 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the Stage 5 (object_creation) driver plus its three
// private helpers. All four are genuinely object-creation's own stage logic —
// unlike the other findings/zero-finding helpers that used to sit nearby in
// runStage.mjs (buildFindingsSectionForReport, hasAnyScenarioResult,
// findJustCompletedZeroFindingsScenario), which serve runFinalReport and
// runExecution and stayed behind (see unit-commit/findingsSummary.mjs).
//
// runObjectCreation has since been decomposed into the seven collaborators
// imported below, each a named phase of the stage. This file is now the driver
// alone: it owns the phase ORDER and nothing else.
import { readObjectsManifest } from './objectsManifest.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { dispatchMatrixObjectCreation } from './objectMatrixDispatch.mjs'
import { applyProfileSnapshotMerge } from './objectProfileMerge.mjs'
import { applyV3FreshnessReconcile } from './objectFreshnessReconcile.mjs'
import { allManifestItems, anyItemTerminal, buildAttemptCounter, splitPendingItems } from './objectPendingSelection.mjs'
import { dispatchZeroFindingsPrompt } from './zeroFindingsPrompt.mjs'
import { dispatchObjectCreationRequests } from './objectSpawnManifest.mjs'
import { finishObjectCreation } from './objectStageCompletion.mjs'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { objectCreationMode } from '../trace/stageExecutionMode.mjs'

const reusedFromInventory = (item) => item.reused_from_inventory === true
  || item.source === 'inventory'
  || item.feasibility?.creation_route === 'reuse'

export const isInventoryReuseOnly = (items) => items.length > 0 && items.every(reusedFromInventory)

const creatorCallsFromEvents = (events) => events
  .filter((event) => event.kind === 'object_start' && event.stage === 'object_creation')
  .map((event) => ({ object_name: event.object_name, attempt: event.attempt }))

async function runStartedObjectCreation(state, opts) {
  const manifest = await readObjectsManifest(opts.runDir)
  if (!manifest) return finishObjectCreation(state, {
    runDir: opts.runDir, anyCreated: false, skippedReason: 'objects_to_create.json not found',
  })
  const matrixResult = await dispatchMatrixObjectCreation(state, opts, manifest)
  if (matrixResult) return matrixResult
  const merged = await applyProfileSnapshotMerge(opts.runDir, manifest)
  const objectsToCreate = await applyV3FreshnessReconcile(opts.runDir, merged)
  const events = await readEvents(opts.runDir)
  const creatorCalls = creatorCallsFromEvents(events)
  const { attemptCount, generationFor } = buildAttemptCounter(events)
  const pending = splitPendingItems(objectsToCreate, attemptCount)
  if (pending.standaloneFiles.length > 0 || pending.strategyObjects.length > 0) {
    const calls = [...pending.standaloneFiles, ...pending.strategyObjects]
      .map((item) => ({ object_name: item.name, attempt: generationFor(item.name) }))
    const staged = await beginStageWithEvent(state.task, state.run, 'object_creation', {
      runDir: opts.runDir, stageDetails: objectCreationMode({ creatorCalls: calls }),
    })
    return dispatchObjectCreationRequests({ ...state, task: staged.task, run: staged.run }, opts, {
      ...pending, generationFor,
    })
  }
  const allItems = allManifestItems(objectsToCreate)
  const reuseOnly = isInventoryReuseOnly(allItems) && creatorCalls.length === 0
  const anyCreated = anyItemTerminal(allItems)
  if (anyCreated) await dispatchZeroFindingsPrompt(opts.runDir, allItems)
  return finishObjectCreation(state, {
    runDir: opts.runDir, anyCreated, skippedReason: 'No pending items in objects_to_create.json',
    objectsManifest: objectsToCreate, creatorCalls, reuseOnly,
  })
}

export async function runObjectCreation(state, opts) {
  const stageStatus = state.task.stages.object_creation.status
  if (stageStatus === 'completed' || stageStatus === 'skipped') return state
  const stageDetails = objectCreationMode()
  const started = await beginStageWithEvent(state.task, state.run, 'object_creation', {
    runDir: opts.runDir, stageDetails,
  })
  const startedState = { ...state, task: started.task, run: started.run }
  try {
    return await runStartedObjectCreation(startedState, opts)
  } catch (error) {
    if (error?.type === 'SpawnSignal') throw error
    await finishStageWithEvent(started.task, started.run, 'object_creation', {
      runDir: opts.runDir, stageDetails,
    })
    throw error
  }
}
