// skills/qa-browser-test/scripts/lib/object-provisioning/objectMatrixDispatch.mjs
// The matrix (sub-object-v1) per-page build path of Stage 5, extracted from
// objectCreationStage.mjs's runObjectCreation. It runs to completion — return
// or spawn — before ANY legacy-path work, so a matrix manifest never reaches
// the profiles merge or the v3 reconcile (objectsManifest.mjs's tests rely on
// exactly that).
import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { saveState, beginStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildPageBuilderRequest } from './objectCreatorBuilder.mjs'
import { finishObjectCreation } from './objectStageCompletion.mjs'
import { objectCreationMode } from '../trace/stageExecutionMode.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { prepareScreenshotStages } from '../unit-commit/screenshotDispatchPrep.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { authenticateObjectSessions as authenticateObjectSessionsDefault } from '../browser-session/objectSessionAuth.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { recordStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { buildAttemptCounter } from './objectPendingSelection.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'

/** Pure. F6: zero-object pages are treated as done (no work to do → skip). */
export function pageIsDone(unit) {
  return unit.objects.length === 0 || unit.objects.every((o) => o.created === true)
}

/**
 * Pure: did any real work land on this matrix?
 *
 * Deliberately narrower than the legacy path's anyItemTerminal (which also
 * counts partial/failed/out_of_scope): a matrix page unit's objects carry the
 * `created` boolean pageIsDone itself keys on, and only that. Pinned so the
 * asymmetry cannot be "tidied" into agreement by accident.
 */
export function matrixAnyCreated(units) {
  return units.some((u) => u.objects.some((o) => o.created === true))
}

export function pendingMatrixUnits(units, attemptCount) {
  return units.filter((unit) =>
    !pageIsDone(unit) && attemptCount(unit.pageId) < MAX_SPAWN_ATTEMPTS)
}

/** Pure: the per-page spawn manifest. */
export function buildMatrixSpawnManifest({ orchestratorPreamble, requests, pendingUnits }) {
  return {
    orchestrator_preamble: orchestratorPreamble,
    requests,
    schema: 'sub-object-v1',
    pending_pages: pendingUnits.map((u) => ({ page_id: u.pageId, label: u.label, chapter: u.chapter, object_ids: u.objects.map((o) => o.id) })),
  }
}

const matrixCreatorCalls = (requests) => requests.map((request) => ({
  object_name: dispatchOf(request).args.label,
  attempt: request.generation,
}))

async function recordMatrixDispatches(runDir, manifestPath, sessionOwnerDir, units, requests) {
  await recordStageDispatches(runDir, requests.map((request, index) => ({
    stage: 'object_creation', unit_kind: 'object', unit_id: units[index].pageId,
    generation: request.generation, output_path: dispatchOf(request).args.output_file,
    session: dispatchOf(request).env.QA_BROWSER_PW_SESSION, parallel: false,
    session_owner_dir: sessionOwnerDir, manifest_path: manifestPath, request_index: index,
    ...dispatchLedgerEvidence(runDir, request),
  })))
}

/**
 * Returns the next state when the matrix is fully built, throws spawnSignal
 * when pages remain, and returns null when this is not a matrix manifest at
 * all — the signal to the caller to take the legacy path.
 *
 * assertStrategyTestRunUsable runs BEFORE the all-done check, so an unusable
 * strategy-test run dir fails a matrix run even when there is nothing left to
 * dispatch. The legacy path asserts only on its dispatching branch; that
 * difference is load-bearing and preserved.
 */
export async function dispatchMatrixObjectCreation(state, opts, objectsToCreate) {
  const { isSubObjectV1, parseMatrix, pageBuildUnits } = await import('../test-plan/subObjectV1.mjs')
  if (!isSubObjectV1(objectsToCreate)) return null
  const { task, run } = state
  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'object_creation' })
  const model = parseMatrix(objectsToCreate)
  const units = pageBuildUnits(model)
  const { generationFor, attemptCount } = buildAttemptCounter(await readEvents(opts.runDir))
  const pendingUnits = pendingMatrixUnits(units, attemptCount)
  if (pendingUnits.length === 0) {
    // The matrix path returns here before the legacy handoff guard, so the check must run
    // here too — matrix manifests carry off-enum statuses like 'planned' that leak the same way.
    return await finishObjectCreation(state, {
      runDir: opts.runDir,
      anyCreated: matrixAnyCreated(units),
      skippedReason: 'No pending pages in matrix objects_to_create.json',
      objectsManifest: objectsToCreate,
    })
  }

  const headless = task.flags?.headless ?? true
  const sessionOwnerDir = opts.sessionOwnerDir ?? SESSION_OWNER_DIR
  const authenticateObjectSessions = opts.authenticateObjectSessions ?? authenticateObjectSessionsDefault
  await authenticateObjectSessions({ runDir: opts.runDir, laneCount: 1,
    envInfo: mergeConfig(process.env, loadDotenv()), sessionOwnerDir })
  const requests = pendingUnits.map((u, i) => buildPageBuilderRequest(u, model, opts.runDir, i, {
    strategyTestRunDir, headless, sessionOwnerDir, generation: generationFor(u.pageId),
  }))
  await prepareScreenshotStages({
    sessionOwnerDir, runDir: opts.runDir, kind: 'object', unitIds: pendingUnits.map((unit) => unit.pageId),
    clearScreenshots: opts.clearStagedScreenshots,
  })
  const manifest = buildMatrixSpawnManifest({
    orchestratorPreamble: buildPreamble({ runDir: strategyTestRunDir }),
    requests,
    pendingUnits,
  })

  const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
  assertRequiredEnv(manifest, process.env)
  await recordMatrixDispatches(opts.runDir, manifestPath, sessionOwnerDir, pendingUnits, requests)
  await writeJson(manifestPath, manifest)
  const stageDetails = objectCreationMode({ creatorCalls: matrixCreatorCalls(requests) })
  const { task: t, run: r } = await beginStageWithEvent(task, run, 'object_creation', {
    runDir: opts.runDir,
    stageDetails,
    attempt: stageAttemptFor(task, 'object_creation'),
  })
  await saveState({ ...state, task: t, run: r })
  throw spawnSignal(manifestPath)
}
