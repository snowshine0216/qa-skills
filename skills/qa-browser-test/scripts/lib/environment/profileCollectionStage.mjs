// skills/qa-browser-test/scripts/lib/environment/profileCollectionStage.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the profile_collection stage driver,
// runProfileCollection.

import { join } from 'node:path'
import { fileExists, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, finishStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { loadRegistry } from './profileRegistry.mjs'
import { buildProfilesManifest } from './profilesStageBuilder.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'

export async function runProfileCollection(state, opts) {
  const { task, run } = state
  if (task.stages.profile_collection?.status === 'completed') return state

  // Resume check: if in_progress and profiles_snapshot.json exists → complete
  if (task.stages.profile_collection?.status === 'in_progress') {
    const snapshotExists = await fileExists(join(opts.runDir, 'profiles_snapshot.json'))
    if (snapshotExists) {
      const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
      return { ...state, task: completedTask, run: completedRun }
    }
  }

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

  const needsPrompt = manifest.profiles.some((p) => p.missing.length > 0 || p.conflicts.length > 0)

  if (manifest.profiles.length === 0) {
    const { task: t, run: r } = await finishStageWithEvent(task, run, 'profile_collection', {
      runDir: opts.runDir,
      status: 'skipped',
      skipped_reason: 'no strategy objects require profiles',
    })
    await saveState({ ...state, task: t, run: r })
    return { ...state, task: t, run: r }
  }

  if (needsPrompt && task.flags?.skip_confirm) {
    const missingByProfile = manifest.profiles
      .filter((p) => p.missing.length > 0 || p.conflicts.length > 0)
      .map((p) => `${p.name}: missing [${p.missing.join(', ')}]${p.conflicts.length ? `, conflicts on [${p.conflicts.map((c) => c.field).join(', ')}]` : ''}`)
      .join('; ')
    throw new Error(
      `profile_collection: cannot prompt under --skip-confirm. Missing fields — ${missingByProfile}. Populate the registry or pass --profile-* flags.`,
    )
  }
  if (!needsPrompt && manifest.profiles.length > 0) {
    // Auto-complete: write snapshot directly and advance
    const runDefault = opts.cliDefault
      || registry.default_profile
      || (manifest.profiles[0]?.name ?? null)
    const snapshot = {
      version: 1,
      default_profile: runDefault,
      profiles: Object.fromEntries(manifest.profiles.map((p) => [p.name, p.known])),
    }
    await writeJson(join(opts.runDir, 'profiles_snapshot.json'), snapshot)
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
    await saveState({ ...state, task: completedTask, run: completedRun })
    return { ...state, task: completedTask, run: completedRun }
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_profiles.json')
  await writeJson(manifestPath, manifest)
  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, { stage: 'profile_collection', subagent: 'orchestrator', attempt: 1, manifest_path: manifestPath, timestamp: nowIso() })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
