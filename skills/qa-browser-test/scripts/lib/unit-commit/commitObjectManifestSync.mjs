// The objects-manifest mirrors an OBJECT commit performs (atomicUnitCommit.mjs's
// commitUnitLocked). Two separate locked read-modify-writes, deliberately kept apart: the
// status mirror must land before the object_end event, while findings_synced_files is only
// known after the findings phase has run. Relocated from commitUnitLocked, its only caller.
//
// Task 8b: both route through the LOCKED variant — commitUnitLocked already runs inside
// commitUnit's withCommitLock, so acquiring a second (non-reentrant) lock would deadlock.
// Missing manifest → null (skip, unchanged contract); a legacy monolith throws
// OBJECTS_MIGRATION_REQUIRED and propagates as this commit's failure.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { updateObjectStatusLocked, updateEntryStatus } from '../object-provisioning/objectsManifest.mjs'
import { findNamedEntry, mergeCloneCommitFields, overlayNamedEntry } from '../object-provisioning/cloneRecipe.mjs'
import { unitRelativePaths } from './unitContainer.mjs'

/**
 * Pure. The manifest-entry patch for one committed object.
 *
 * Checklist 2 / Task 4 (fix A4, page-id gap): a matrix (sub-object-v1) commit's `unitId` is
 * a PAGE id (e.g. "1.2" — see objectCreatorBuilder.mjs's buildPageBuilderRequest, which sets
 * QA_BROWSER_UNIT_ID to the page id, not any one object's id), and `result.objects[]` carries
 * the per-object outcomes for that page. objectsManifest.mjs's updateEntryStatus has no
 * manifest row for a page itself (sub-object-v1 entries are keyed by object id) — it
 * recognizes a page id and applies per-object updates from `fields.objects` instead of the
 * scalar `status`/`errors`/etc used for a single-object entry (which have nowhere to land on
 * a page). So `objects` is passed through whenever the committed result is page-shaped and
 * the scalar fields below are simply ignored by that branch. A single-object (flat) commit is
 * unaffected — `result.objects` is undefined there, so the key is omitted entirely.
 *
 * `components` is a Task 2 pass-through only — Task 4 formalizes derivation storage inside
 * objectsManifest.mjs itself; this just carries components[] onto the entry.
 */
export function buildObjectEntryFields({ unitId, result, objectStatus, canonicalErrors, attempt, hasComponents, lastAttemptAt }) {
  return {
    status: objectStatus,
    errors: canonicalErrors,
    result_path: unitRelativePaths('object', unitId).resultPath,
    last_attempt_at: lastAttemptAt,
    attempts: attempt,
    ...(hasComponents ? { components: result.components } : {}),
    ...(Array.isArray(result.objects) ? { objects: result.objects } : {}),
  }
}

/** Mirrors this commit's outcome onto the object's manifest entry. */
export async function mirrorObjectStatus({ runDir, unitId, result, objectStatus, canonicalErrors, attempt, hasComponents }) {
  const fields = buildObjectEntryFields({
    unitId, result, objectStatus, canonicalErrors, attempt, hasComponents,
    lastAttemptAt: result.completed_at ?? nowIso(),
  })
  await updateObjectStatusLocked(runDir, (manifest) => {
    const next = updateEntryStatus(manifest, unitId, fields)
    const entry = findNamedEntry(next, unitId)
    if (!entry) return next
    const patch = mergeCloneCommitFields({ entry, result, fields: {} })
    return Object.keys(patch).length === 0 ? next : overlayNamedEntry(next, unitId, patch)
  })
}

/** Records the knowledge files this object's findings sync produced. */
export async function mirrorFindingsSyncedFiles({ runDir, unitId, findingsSynced }) {
  await updateObjectStatusLocked(runDir, (manifest) =>
    updateEntryStatus(manifest, unitId, { findings_synced_files: findingsSynced }))
}
