// skills/qa-browser-test/scripts/lib/environment/profileCollectionStage.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated the
// profile_collection stage driver here verbatim from runStage.mjs.
// runProfileCollection has since been decomposed on its own terms under the
// qa-browser-test size ratchet, across three collaborators: profileCollectionResume
// (the resume check), profilePromptGuard (whether an operator is needed) and
// profileSnapshot (the two outcomes that do not dispatch a subagent). What is left
// here is the order those are tried in, characterized by
// test/environment/profileCollectionStageOrdering.test.mjs.
//
// Still exported for in-process regression coverage, and imported by BOTH
// pipeline/stageDispatch.mjs (STAGE_HANDLERS, the production caller) and
// pipeline/runStage.mjs's `run-stage profile_collection` subprocess-testing
// subcommand — two call sites, so the exported name is load-bearing.

import { join } from 'node:path'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { loadRegistry } from './profileRegistry.mjs'
import { buildProfilesManifest } from './profilesStageBuilder.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { resolveProfileCollectionResume } from './profileCollectionResume.mjs'
import { assertPromptAllowed, needsProfilePrompt } from './profilePromptGuard.mjs'
import { skipProfileCollection, autoCompleteProfileCollection } from './profileSnapshot.mjs'

export async function runProfileCollection(state, opts) {
  const { task, run } = state
  if (task.stages.profile_collection?.status === 'completed') return state

  const resumed = await resolveProfileCollectionResume(state, opts)
  if (resumed) return resumed

  const objectsToCreate = await readObjectsManifest(opts.runDir) ?? { strategy_objects: [], standalone_files: [] }
  const registry = await loadRegistry(opts.registryPath)

  const manifest = buildProfilesManifest({
    runId: task.run_id,
    runDir: opts.runDir,
    registryPath: opts.registryPath,
    objectsToCreate,
    registry,
    runtimeProfiles: opts.runtimeProfiles || {},
    flagOverrides: opts.flagOverrides || {},
    cliDefault: opts.cliDefault || null,
    supportingOverrides: opts.supportingOverrides || {},
  })

  // Nothing to collect wins over "cannot prompt": an unattended run with no profiles
  // skips cleanly rather than failing on a prompt it never needed.
  if (manifest.profiles.length === 0) return skipProfileCollection(state, opts)
  assertPromptAllowed(manifest, task)
  if (!needsProfilePrompt(manifest)) return autoCompleteProfileCollection(state, opts, manifest, registry)

  const manifestPath = join(opts.runDir, 'spawn_manifest_profiles.json')
  await writeJson(manifestPath, manifest)
  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, { stage: 'profile_collection', subagent: 'orchestrator', attempt: 1, manifest_path: manifestPath, timestamp: nowIso() })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
