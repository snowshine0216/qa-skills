// skills/qa-browser-test/scripts/lib/object-provisioning/objectProfileMerge.mjs
// Stage 3.5's env_info pre-fill, extracted from objectCreationStage.mjs's
// runObjectCreation. Safe no-op if the snapshot is absent (legacy run, or no
// profiles needed).
import { join } from 'node:path'
import { readJson, fileExists } from '../../../../../lib/json-io.mjs'
import { mergeProfileWithOverrides } from '../environment/profileRegistry.mjs'
import { updateObjectStatus } from './objectsManifest.mjs'
import { redactCredentialFields } from '../../../../../lib/credentialExposure.mjs'

/**
 * Pure: Stage 3.5's env_info-merge transform — folds each strategy object's
 * snapshot-resolved profile (+ per-object creation_profile_overrides) into
 * env_info. An entry whose profile name has no match in the snapshot is
 * returned unchanged (never invents a profile). Task 8c: this is handed to
 * updateObjectStatus as a real transform (repository-native
 * read-transform-write) instead of a read-merge-then-raw-overwrite, so the SAME
 * merge logic runs whether the store is canonical or (a genuine, non-no-op)
 * legacy mutation attempt — see applyProfileSnapshotMerge below for the no-op
 * guard that decides whether to call it at all.
 */
export function mergeProfilesTransform(snapshot, runDefault) {
  return (current) => ({
    ...current,
    strategy_objects: (current.strategy_objects || []).map((obj) => {
      if (obj.reused_from_inventory === true) return obj
      const profileName = obj.creation_profile || runDefault || 'default'
      const profile = snapshot.profiles[profileName]
      if (!profile) return obj
      const envInfo = redactCredentialFields(mergeProfileWithOverrides(profile, obj.creation_profile_overrides))
      return { ...obj, env_info: envInfo }
    }),
  })
}

/**
 * Task 8c (gap-fix): extractProfilesNeeded synthesizes a 'default' profile
 * for any strategy object lacking creation_profile, so profiles_snapshot.json
 * exists for EVERY run with >=1 strategy object — meaning the old
 * `mergedObjs.length > 0` guard (really just `strategyObjs.length > 0`) fired
 * on every non-matrix run with objects to create, unconditionally calling
 * the raw legacy writer. On a canonical run that wrote a legacy monolith
 * beside the canonical directory, permanently bricking it
 * (OBJECTS_LAYOUT_AMBIGUOUS on every future read) — this blocked EVERY
 * canonical non-matrix run with >=1 object, not merely a latent edge case.
 *
 * Fix: route through updateObjectStatus (repository-native, self-locking —
 * this function holds no commit lock) with a real transform, but only past a
 * no-op guard first (mirrors reconciler.mjs's needsLegacyStatusUpdate):
 * compute the merge locally and compare — a no-op (nothing resolves to a known
 * profile) never calls updateObjectStatus at all, so an untouched LEGACY run
 * stays readable through this stage. A legacy run that DOES need a real merge
 * still fails closed with OBJECTS_MIGRATION_REQUIRED, exactly per
 * plan-shared-context.md Global Constraints ("Any workflow that would mutate a
 * legacy artifact must require explicit migration"). Missing/OBJECTS_MISSING
 * falls back to the originally-read (unmerged) value — updateObjectStatus
 * already resolves that to null rather than throwing.
 */
export async function applyProfileSnapshotMerge(runDir, objectsToCreate) {
  const snapshotPath = join(runDir, 'profiles_snapshot.json')
  if (!(await fileExists(snapshotPath))) return objectsToCreate

  const snapshot = await readJson(snapshotPath, { profiles: {}, default_profile: null })
  const transform = mergeProfilesTransform(snapshot, snapshot.default_profile)
  const merged = transform(objectsToCreate)
  if (JSON.stringify(merged.strategy_objects) === JSON.stringify(objectsToCreate.strategy_objects)) {
    return objectsToCreate
  }

  const updated = await updateObjectStatus(runDir, transform)
  return updated ?? objectsToCreate
}
