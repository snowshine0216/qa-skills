// skills/qa-browser-test/scripts/lib/object-provisioning/objectSpawnManifest.mjs
// The legacy (non-matrix) Stage-5 dispatch, extracted from
// objectCreationStage.mjs's runObjectCreation. The orchestrator (main Claude
// session) reads the manifest this writes and handles:
//   1. AskUserQuestion for approval
//   2. AskUserQuestion for env_info on each strategy object
//   3. Spawning qa-standalone-file-creator subagents for files
//   4. Driving browser directly for strategy objects
import { dirname, join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { saveState, beginStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildStandaloneFileCreatorRequest } from './standaloneFileCreatorBuilder.mjs'
import { buildObjectCreatorRequest } from './objectCreatorBuilder.mjs'
import { deriveSessionName, objectSessionName } from '../browser-session/sessionName.mjs'
import {
  authenticateObjectSessions as authenticateObjectSessionsDefault,
  closeObjectSessionBeforeRetry as closeObjectSessionBeforeRetryDefault,
} from '../browser-session/objectSessionAuth.mjs'
import { loadDotenv, mergeConfig } from '../../../../../lib/env.mjs'
import { recordStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { prepareScreenshotStages } from '../unit-commit/screenshotDispatchPrep.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'

async function recordObjectDispatches(
  runDir, standaloneFiles, strategyObjects, standaloneRequests, objectRequests,
  manifestPath, sessionOwnerDir,
) {
  await recordStageDispatches(runDir, [
    ...standaloneRequests.map((request, index) => ({
      stage: 'object_creation', unit_kind: 'standalone', unit_id: standaloneFiles[index].name,
      generation: request.generation, output_path: dispatchOf(request).args.output_file,
      result_path: standaloneFiles[index].target_path, session: null, parallel: true,
      session_owner_dir: sessionOwnerDir,
      manifest_path: manifestPath, request_index: index,
      ...dispatchLedgerEvidence(runDir, request),
    })),
    ...objectRequests.map((request, index) => ({
      stage: 'object_creation', unit_kind: 'object', unit_id: strategyObjects[index].name,
      generation: request.generation, output_path: dispatchOf(request).args.output_file,
      session: dispatchOf(request).env.QA_BROWSER_PW_SESSION, parallel: false,
      session_owner_dir: sessionOwnerDir,
      manifest_path: manifestPath, request_index: standaloneRequests.length + index,
      ...dispatchLedgerEvidence(runDir, request),
    })),
  ])
}

/**
 * Pure: the Stage-5 spawn manifest. `requests` is the live contract —
 * standalone files first, then strategy objects. `pending_standalone_files`
 * and `pending_strategy_objects` are backward-compat projections carrying a
 * FIXED field subset each; anything not listed here (status, components,
 * env_info, …) deliberately does not cross the boundary.
 */
export function buildLegacyObjectManifest({ orchestratorPreamble, standaloneRequests, objectRequests, standaloneFiles, strategyObjects }) {
  return {
    orchestrator_preamble: orchestratorPreamble,
    requests: [...standaloneRequests, ...objectRequests],
    // backward-compat legacy fields
    pending_standalone_files: standaloneFiles.map((f) => ({
      name: f.name,
      target_path: f.target_path,
      format: f.format,
      creation_spec: f.creation_spec,
      when_to_use: f.when_to_use,
      scenarios: f.scenarios,
    })),
    pending_strategy_objects: strategyObjects.map((o) => ({
      name: o.name,
      object_type: o.object_type,
      target_location: o.target_location,
      when_to_use: o.when_to_use,
      creation_steps: o.creation_steps,
      scenarios: o.scenarios,
    })),
  }
}

async function prepareObjectSessions(opts, strategyObjects, generationFor) {
  if (strategyObjects.length === 0) return
  const laneNumbers = [...new Set(strategyObjects.map((object) => object.laneNumber).filter(Number.isInteger))]
  const laneCount = laneNumbers.length > 0 ? Math.max(...laneNumbers) : 1
  const closeBeforeRetry = opts.closeObjectSessionBeforeRetry ?? closeObjectSessionBeforeRetryDefault
  for (const object of strategyObjects.filter((entry) => generationFor(entry.name, 'strategy_object') > 1)) {
    await closeBeforeRetry({
      runDir: opts.runDir, laneNumber: object.laneNumber ?? 1, laneCount,
      session: object.priorSession, sessionOwnerDir: opts.sessionOwnerDir ?? SESSION_OWNER_DIR,
    })
  }
  const authenticateObjectSessions = opts.authenticateObjectSessions ?? authenticateObjectSessionsDefault
  await authenticateObjectSessions({
    runDir: opts.runDir, laneCount,
    ...(laneNumbers.length > 0 ? { laneNumbers } : {}),
    envInfo: mergeConfig(process.env, loadDotenv()),
    sessionOwnerDir: opts.sessionOwnerDir ?? SESSION_OWNER_DIR,
  })
}

async function clearObjectScreenshotStages(opts, strategyObjects) {
  const sessionOwnerDir = opts.sessionOwnerDir ?? SESSION_OWNER_DIR
  await prepareScreenshotStages({
    sessionOwnerDir, runDir: opts.runDir, kind: 'object', unitIds: strategyObjects.map((object) => object.name),
    clearScreenshots: opts.clearStagedScreenshots,
  })
}

/**
 * Effect: always throws spawnSignal — this is the dispatching exit of Stage 5.
 *
 * Per-item tracking is handled by reconcileFromDisk (per-unit rework): it derives
 * items_total/items_completed/items_pending from objects_to_create.json status
 * fields whenever the orchestrator commits a unit via write-object-meta.
 */
export async function dispatchObjectCreationRequests(state, opts, { standaloneFiles, strategyObjects, generationFor }) {
  const { task, run } = state
  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'object_creation' })
  const standaloneRequests = standaloneFiles.map(
    (f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i, {
      strategyTestRunDir, generation: generationFor(f.name, 'standalone_file'),
    })
  )
  const objectHeadless = task.flags?.headless ?? true
  await prepareObjectSessions(opts, strategyObjects, generationFor)
  const sessionOwnerDir = opts.sessionOwnerDir ?? SESSION_OWNER_DIR
  const objectRequests = strategyObjects.map(
    (o, i) => buildObjectCreatorRequest(o, opts.runDir, i, {
      strategyTestRunDir, headless: objectHeadless, generation: generationFor(o.name, 'strategy_object'),
      sessionName: o.laneNumber ? objectSessionName(opts.runDir, o.laneNumber) : deriveSessionName(opts.runDir),
      sessionOwnerDir,
    })
  )

  await Promise.all(objectRequests.map((request) => (
    mkdir(dirname(dispatchOf(request).args.output_file), { recursive: true })
  )))
  await clearObjectScreenshotStages(opts, strategyObjects)

  const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
  await recordObjectDispatches(opts.runDir, standaloneFiles, strategyObjects,
    standaloneRequests, objectRequests, manifestPath, sessionOwnerDir)

  const manifest = buildLegacyObjectManifest({
    orchestratorPreamble: buildPreamble({ runDir: strategyTestRunDir }),
    standaloneRequests,
    objectRequests,
    standaloneFiles,
    strategyObjects,
  })

  assertRequiredEnv(manifest, process.env)
  await writeJson(manifestPath, manifest)

  // Write a standalone-only manifest so usageEstimator can locate standalone prompts
  // by searching the 'spawn_manifest_standalone' prefix (see usageEstimator.mjs).
  if (standaloneRequests.length > 0) {
    const standaloneManifestPath = join(opts.runDir, 'spawn_manifest_standalone_files.json')
    await writeJson(standaloneManifestPath, { requests: standaloneRequests })
  }

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'object_creation', {
    runDir: opts.runDir, attempt: stageAttemptFor(task, 'object_creation'),
  })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
