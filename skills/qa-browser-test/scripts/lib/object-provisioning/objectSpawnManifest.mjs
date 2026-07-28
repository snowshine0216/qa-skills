// skills/qa-browser-test/scripts/lib/object-provisioning/objectSpawnManifest.mjs
// The legacy (non-matrix) Stage-5 dispatch, extracted from
// objectCreationStage.mjs's runObjectCreation. The orchestrator (main Claude
// session) reads the manifest this writes and handles:
//   1. AskUserQuestion for approval
//   2. AskUserQuestion for env_info on each strategy object
//   3. Spawning qa-standalone-file-creator subagents for files
//   4. Driving browser directly for strategy objects
import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { saveState, beginStageWithEvent } from '../run-context/workflowState.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildStandaloneFileCreatorRequest } from './standaloneFileCreatorBuilder.mjs'
import { buildObjectCreatorRequest } from './objectCreatorBuilder.mjs'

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
    (f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i, { strategyTestRunDir })
  )
  const objectHeadless = task.flags?.headless ?? true
  const objectRequests = strategyObjects.map(
    (o, i) => buildObjectCreatorRequest(o, opts.runDir, i, {
      strategyTestRunDir, headless: objectHeadless, generation: generationFor(o.name),
    })
  )

  const manifest = buildLegacyObjectManifest({
    orchestratorPreamble: buildPreamble({ runDir: strategyTestRunDir }),
    standaloneRequests,
    objectRequests,
    standaloneFiles,
    strategyObjects,
  })

  const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
  assertRequiredEnv(manifest, process.env)
  await writeJson(manifestPath, manifest)

  // Write a standalone-only manifest so usageEstimator can locate standalone prompts
  // by searching the 'spawn_manifest_standalone' prefix (see usageEstimator.mjs).
  if (standaloneRequests.length > 0) {
    const standaloneManifestPath = join(opts.runDir, 'spawn_manifest_standalone_files.json')
    await writeJson(standaloneManifestPath, { requests: standaloneRequests })
  }

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'object_creation', { runDir: opts.runDir })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
