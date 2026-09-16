// skills/qa-browser-test/scripts/lib/environment/profileSnapshot.mjs
// The profile_collection stage's two terminal outcomes that do NOT dispatch a
// subagent — the empty-profile skip and the auto-complete snapshot — split out of
// environment/profileCollectionStage.mjs's runProfileCollection under the
// qa-browser-test size ratchet.

import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { redactCredentialFields } from '../../../../../lib/credentialExposure.mjs'
import { beginStageWithEvent, finishStageWithEvent, saveState } from '../run-context/workflowState.mjs'

/**
 * Pure: which profile this run treats as its default. The precedence is
 * cliDefault > the registry's own default > the first profile's name, each rung
 * pinned separately by profileCollectionStageOrdering.test.mjs's Q7a/Q7b/Q7c so the
 * ORDER is evidence rather than just the winning value.
 */
export function resolveRunDefaultProfile(manifest, registry, cliDefault) {
  return cliDefault
    || registry.default_profile
    || (manifest.profiles[0]?.name ?? null)
}

/** Pure: the profiles_snapshot.json body for an auto-completed run. */
export function buildProfilesSnapshot(manifest, runDefault) {
  return {
    version: 1,
    default_profile: runDefault,
    profiles: Object.fromEntries(manifest.profiles.map((p) => [p.name, redactCredentialFields(p.known)])),
  }
}

/**
 * I/O: no strategy object needs a profile, so the stage is skipped rather than run.
 * Persisted, not merely returned — the skipped status has to survive the process.
 */
export async function skipProfileCollection(state, opts) {
  const { task, run } = state
  const started = await beginStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
  const { task: t, run: r } = await finishStageWithEvent(started.task, started.run, 'profile_collection', {
    runDir: opts.runDir,
    status: 'skipped',
    skipped_reason: 'no strategy objects require profiles',
  })
  await saveState({ ...state, task: t, run: r })
  return { ...state, task: t, run: r }
}

/**
 * I/O: everything the operator would have been asked for is already known, so write
 * the snapshot and advance without a prompt. The snapshot lands BEFORE the stage is
 * marked complete, so a later resume that sees 'completed' can never be the first
 * thing to look for a file that was never written.
 */
export async function autoCompleteProfileCollection(state, opts, manifest, registry) {
  const { task, run } = state
  const runDefault = resolveRunDefaultProfile(manifest, registry, opts.cliDefault)
  await writeJson(join(opts.runDir, 'profiles_snapshot.json'), buildProfilesSnapshot(manifest, runDefault))
  const started = await beginStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
  const { task: completedTask, run: completedRun } = await finishStageWithEvent(
    started.task, started.run, 'profile_collection', { runDir: opts.runDir },
  )
  await saveState({ ...state, task: completedTask, run: completedRun })
  return { ...state, task: completedTask, run: completedRun }
}
