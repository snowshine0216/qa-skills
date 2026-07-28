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

export async function runObjectCreation(state, opts) {
  const stageStatus = state.task.stages.object_creation.status
  if (stageStatus === 'completed' || stageStatus === 'skipped') return state

  // Read the objects manifest — if it doesn't exist or is empty, skip
  const manifest = await readObjectsManifest(opts.runDir)
  if (!manifest) {
    return await finishObjectCreation(state, {
      runDir: opts.runDir,
      anyCreated: false,
      skippedReason: 'objects_to_create.json not found',
    })
  }

  // The matrix (sub-object-v1) path runs to completion — return or spawn —
  // before any legacy-path work; null means "not a matrix manifest".
  const matrixResult = await dispatchMatrixObjectCreation(state, opts, manifest)
  if (matrixResult) return matrixResult

  // Stage 3.5's env_info pre-fill, then the v3 freshness gate + reconcile.
  // Both run BEFORE the pending lists are computed, and in this order: the
  // reconcile must see profile-merged entries, not the raw manifest.
  const merged = await applyProfileSnapshotMerge(opts.runDir, manifest)
  const objectsToCreate = await applyV3FreshnessReconcile(opts.runDir, merged)

  const { attemptCount, generationFor } = buildAttemptCounter(await readEvents(opts.runDir))
  const { standaloneFiles, strategyObjects } = splitPendingItems(objectsToCreate, attemptCount)

  if (standaloneFiles.length === 0 && strategyObjects.length === 0) {
    const allItems = allManifestItems(objectsToCreate)
    const anyCreated = anyItemTerminal(allItems)
    // An already-terminal object that owes findings re-dispatches instead of
    // closing the stage — so this throws rather than returning, when it fires.
    if (anyCreated) await dispatchZeroFindingsPrompt(opts.runDir, allItems)
    return await finishObjectCreation(state, {
      runDir: opts.runDir,
      anyCreated,
      skippedReason: 'No pending items in objects_to_create.json',
      objectsManifest: objectsToCreate,
    })
  }

  return await dispatchObjectCreationRequests(state, opts, { standaloneFiles, strategyObjects, generationFor })
}
