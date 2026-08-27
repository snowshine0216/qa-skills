import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { deriveStatusFromComponents } from './componentReadiness.mjs'
import {
  readObjectsManifest as repoReadObjectsManifest,
  updateObjectsManifest,
  updateObjectsManifestLocked,
  qualifiedObjectKey,
  resolveQualifiedObject,
} from './objectsRepository.mjs'

export const STATUSES = ['pending', 'in_progress', 'created', 'partial', 'failed', 'blocked', 'out_of_scope']

// The set of statuses that mean an object has been handled (success, partial, definitively
// failed, or descoped-as-stale by the v3 reconcile). Anything NOT in this set is considered
// non-terminal at handoff.
const HANDOFF_TERMINAL = new Set(['created', 'partial', 'failed', 'blocked', 'out_of_scope'])

export function isValidStatus(status) {
  return STATUSES.includes(status)
}

/**
 * I/O: backward-compatible read — resolves to `null` when no objects
 * artifact exists yet, instead of the repository-native OBJECTS_MISSING
 * throw, preserving the "missing → null" contract atomicUnitCommit.mjs and
 * reconciler.mjs already depend on (`if (manifest) { ... }`). Every other
 * repository-native behavior (legacy-only read, canonical-only detection
 * stub, fail-closed OBJECTS_LAYOUT_AMBIGUOUS) passes through unchanged. See
 * objectsRepository.mjs for the full detection/mutation semantics this
 * module now delegates to.
 */
export async function readObjectsManifest(runDir) {
  try {
    return await repoReadObjectsManifest(runDir)
  } catch (error) {
    if (error.code === 'OBJECTS_MISSING') return null
    throw error
  }
}

export { updateObjectsManifest, updateObjectsManifestLocked, qualifiedObjectKey, resolveQualifiedObject }

/**
 * I/O: skip-on-missing wrapper shared by updateObjectStatus/updateObjectStatusLocked
 * below — applies `transform` via `updater` (updateObjectsManifest or
 * updateObjectsManifestLocked) and resolves to `null` (skip) when no objects
 * artifact exists yet, mirroring readObjectsManifest's missing→null wrapping
 * above — the "missing → skip" contract atomicUnitCommit.mjs and
 * reconciler.mjs already depend on. Any OTHER repository error — most
 * importantly OBJECTS_MIGRATION_REQUIRED on a legacy run — propagates to the
 * caller unchanged; it must never be swallowed into a silent skip (fail
 * closed per plan-shared-context.md Global Constraints).
 */
async function applyObjectStatusUpdate(updater, runDir, transform) {
  try {
    return await updater(runDir, transform)
  } catch (error) {
    if (error.code === 'OBJECTS_MISSING') return null
    throw error
  }
}

// I/O: object-status mutation for a caller that already holds the commit
// lock (commitObjectManifestSync.mjs, inside commitUnitLocked's withCommitLock).
export function updateObjectStatusLocked(runDir, transform) {
  return applyObjectStatusUpdate(updateObjectsManifestLocked, runDir, transform)
}

// I/O: object-status mutation for a caller that does NOT already hold the
// commit lock — acquires it itself (reconciler.mjs's unlocked callers).
export function updateObjectStatus(runDir, transform) {
  return applyObjectStatusUpdate(updateObjectsManifest, runDir, transform)
}

const RUNTIME_TERMINAL = new Set(['in_progress', 'created', 'partial', 'failed', 'blocked'])

// Pure: merge policy for a retry commit's components[] against the entry's PRIOR
// components[] — checklist 2 / Task 6, binding requirement 2. A retry's creator prompt
// (objectCreatorBuilder.mjs) scopes the subagent to ONLY the previously-failed
// component(s) — "components already verified ready, DO NOT recreate" — so the retry's
// own result MAY omit every already-ready component entirely. Incoming records (keyed by
// `component_id`) REPLACE any prior record for the SAME id; a prior component_id absent
// from the incoming set is carried forward VERBATIM (never dropped, never re-derived,
// never re-ordered ahead of the incoming set). A prior entry with no components[] at all
// (the first-ever commit for this object) is the identity case: incoming wins outright,
// byte-identical to pre-Task-6 behavior.
function mergeComponents(priorComponents, incomingComponents) {
  if (!Array.isArray(priorComponents) || priorComponents.length === 0) return incomingComponents
  const incomingIds = new Set(incomingComponents.map((c) => c?.component_id))
  const carriedForward = priorComponents.filter((c) => !incomingIds.has(c?.component_id))
  return [...carriedForward, ...incomingComponents]
}

// Pure: fields.components (when a non-empty array) is the ONLY authoritative signal for an
// entry's status — checklist 2 / Task 4, binding requirement 1. A direct `fields.status` is
// validated against the derivation but never wins on conflict: componentReadiness.mjs's own
// commit-time validation (checkComponentAwareResult, commitResultValidation.mjs) already rejects
// a disagreeing pair before it ever reaches this module, so derivation "winning" here is a
// silent no-op in the normal case and a defense-in-depth backstop otherwise. Each component
// wrapper carries its verification record under `.verification` (the shape the commit boundary
// stores: `{component_id, status, verification}`) — `c.verification ?? c` tolerates a caller
// (or a hand-built test fixture) passing bare verification records directly.
//
// `priorEntry` (checklist 2 / Task 6) is the manifest row BEFORE this update — its own
// `components[]` (if any) is merged with the incoming set via mergeComponents before
// deriving status, so a retry that omits already-ready components never loses them.
// `priorEntry` is optional (defaults to null) so a caller with no row to merge against
// stays on the incoming-only path.
//
// Final-review finding 3: an entry is component-aware once EITHER side carries
// components — the prior row counts, not just the incoming update. Deriving only from
// the incoming set let a single component-less write (a legacy-shaped retry result, or
// reconciler.mjs re-reading a component-less result.json off disk on every later CLI
// invocation) overwrite a component-aware entry's derived status with whatever scalar
// status it claimed, silently re-accepting an object whose components[] still records a
// failed component: isPendingObject went false so it was never retried, and
// partialObjectsComponentGaps stopped naming the failed component. `created` is derived
// here for the same reason — a component-less update must not set it directly either,
// or the entry reads terminal on the flag while its status says otherwise.
function resolveEntryFields(fields, priorEntry = null) {
  const incoming = Array.isArray(fields?.components) ? fields.components : []
  const prior = Array.isArray(priorEntry?.components) ? priorEntry.components : []
  if (incoming.length === 0 && prior.length === 0) return fields
  const merged = mergeComponents(prior, incoming)
  const status = deriveStatusFromComponents(merged)
  return { ...fields, components: merged, status, created: status === 'created' }
}

// Pure: locate the object ids that belong to page `pageId` on a sub-object-v1 manifest —
// checklist 2 / Task 4, binding requirement 2 (the page-id gap). Two topologies, tried in
// order: (a) `chapters[].pages[].objects[]` — the authoritative id-list per page (see
// lib/test-plan/subObjectV1.mjs's parseMatrix/flattenPages); (b) a direct `objects[].page`
// back-reference, for a manifest shape that carries page membership on the object itself
// instead of (or in addition to) a chapters[] topology. Returns `null` when `pageId` matches
// neither — the caller (updateEntryStatus) treats that as "not a known page" and throws,
// same as an unknown object id.
// NOTE: Page ids (e.g., "1.2") and object ids (e.g., "V1_2") are by construction distinct —
// the manifest.objects array is keyed by object id, and chapters[].pages[].objects[] is an
// array of object ids, not page ids. This prevents collision between page lookups and object
// lookups in updateEntryStatus.
function pageObjectIdsFor(manifest, pageId) {
  const chapters = Array.isArray(manifest.chapters) ? manifest.chapters : []
  for (const chapter of chapters) {
    const page = (chapter.pages || []).find((p) => p.id === pageId)
    if (page) return new Set(page.objects || [])
  }
  const byPageField = manifest.objects.filter((o) => o?.page === pageId).map((o) => o.id)
  return byPageField.length > 0 ? new Set(byPageField) : null
}

// Pure: apply a matrix PAGE-level commit's per-object outcomes onto the manifest's
// object-keyed entries. `objectUpdates` is the caller's per-object outcome array — the exact
// `{id, status?, components?, errors?, ...}` shape already used by the matrix creator result
// (`result.objects[]`, see objectCreatorBuilder.mjs's buildPageBuilderPrompt / reconciler.mjs's
// matrixStatusTransform). Only ids that are BOTH listed in `pageObjectIds` (genuinely on this
// page) AND present in `objectUpdates` are touched; every other object on the page — or
// elsewhere in the manifest — is returned unchanged. This is the API choice for binding
// requirement 2: callers address a page by passing `fields.objects` (per-object outcomes)
// instead of `fields.status`/etc (which have no single object to land on for a page).
function applyPageObjectUpdates(manifest, pageObjectIds, objectUpdates) {
  const updates = Array.isArray(objectUpdates) ? objectUpdates : []
  const byId = new Map(updates.filter((u) => pageObjectIds.has(u?.id)).map((u) => [u.id, u]))
  const objects = manifest.objects.map((o) => {
    const update = byId.get(o.id)
    if (!update) return o
    const { id: _id, ...rest } = update
    const resolved = resolveEntryFields(rest, o)
    if (resolved.status !== undefined && !isValidStatus(resolved.status)) {
      throw new Error(`updateEntryStatus: invalid status "${resolved.status}"`)
    }
    return { ...o, ...resolved }
  })
  return { ...manifest, objects }
}

export function updateEntryStatus(manifest, idOrName, fields) {
  if (isSubObjectV1(manifest)) {
    const priorEntry = manifest.objects.find((o) => o.id === idOrName)
    if (priorEntry) {
      const resolvedFields = resolveEntryFields(fields, priorEntry)
      if (resolvedFields.status !== undefined && !isValidStatus(resolvedFields.status)) {
        throw new Error(`updateEntryStatus: invalid status "${resolvedFields.status}"`)
      }
      const objects = manifest.objects.map((o) => (o.id === idOrName ? { ...o, ...resolvedFields } : o))
      return { ...manifest, objects }
    }
    const pageObjectIds = pageObjectIdsFor(manifest, idOrName)
    if (pageObjectIds) {
      return applyPageObjectUpdates(manifest, pageObjectIds, fields.objects)
    }
    throw new Error(`updateEntryStatus: unknown object id "${idOrName}"`)
  }
  const priorEntry = [...(manifest.strategy_objects || []), ...(manifest.standalone_files || [])]
    .find((e) => e.name === idOrName)
  const resolvedFields = resolveEntryFields(fields, priorEntry)
  if (resolvedFields.status !== undefined && !isValidStatus(resolvedFields.status)) {
    throw new Error(`updateEntryStatus: invalid status "${resolvedFields.status}"`)
  }
  const replace = (arr) => arr.map((e) => e.name === idOrName ? { ...e, ...resolvedFields } : e)
  const strategy_objects = replace(manifest.strategy_objects || [])
  const standalone_files = replace(manifest.standalone_files || [])
  return { ...manifest, strategy_objects, standalone_files }
}

export function summarizeStatus(manifest) {
  if (isSubObjectV1(manifest)) {
    // out_of_scope: 0 — defensive insurance, not reachable today. Sub-object-v1 (matrix)
    // objects never carry iteration_fixture_bindings and are never routed through
    // reconcileObjectsToCreate (the matrix path in objectMatrixDispatch.mjs returns/throws
    // its spawn signal before the v3 reconcile block runs, and
    // reconcileObjectsToCreate only ever maps strategy_objects[]/standalone_files[]) —
    // but keeping this branch's output shape identical to the legacy branch's costs
    // nothing and guards against the same NaN class of bug if that ever changes.
    const counts = { total: manifest.objects.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0, blocked: 0, out_of_scope: 0 }
    for (const o of manifest.objects) {
      const s = RUNTIME_TERMINAL.has(o.status) ? o.status : 'pending'
      counts[s] += 1
    }
    return counts
  }
  const all = [
    ...(manifest.strategy_objects || []),
    ...(manifest.standalone_files || []),
  ]
  const counts = { total: all.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0, blocked: 0, out_of_scope: 0 }
  for (const entry of all) {
    const s = isValidStatus(entry.status) ? entry.status : 'pending'
    counts[s] += 1
  }
  return counts
}

/**
 * Pure: return all manifest entries that are NOT in a terminal status at handoff.
 * Terminal = { created, partial, failed }. Flags: pending, in_progress, and any off-enum
 * value such as 'planned'. Returns an array of the raw entry objects (id or name preserved).
 * Works for both legacy ({ strategy_objects, standalone_files }) and sub-object-v1 ({ objects })
 * manifests.
 */
export function incompleteObjectsAtHandoff(manifest) {
  if (isSubObjectV1(manifest)) {
    return (manifest.objects || []).filter((o) => !HANDOFF_TERMINAL.has(o.status))
  }
  const all = [
    ...(manifest.strategy_objects || []),
    ...(manifest.standalone_files || []),
  ]
  return all.filter((e) => !HANDOFF_TERMINAL.has(e.status))
}

/**
 * Pure: sibling to incompleteObjectsAtHandoff (checklist 2, Task 4, binding requirement 5) —
 * 'partial' is a TERMINAL status (incompleteObjectsAtHandoff never flags it), but a partial
 * component-aware object hides WHICH component(s) kept it out of 'created'. Returns one entry
 * per partial object that carries a non-empty `components[]`, naming the ids of the
 * not-'ready' components — the Stage-5 handoff warning's raw material for "object X is
 * partial because component Y never verified", instead of naming only the object. Works for
 * both legacy ({ strategy_objects, standalone_files }) and sub-object-v1 ({ objects })
 * manifests; an entry with no components (or an empty array) is skipped — nothing to name.
 */
export function partialObjectsComponentGaps(manifest) {
  const all = isSubObjectV1(manifest)
    ? (manifest.objects || [])
    : [...(manifest.strategy_objects || []), ...(manifest.standalone_files || [])]
  return all
    .filter((e) => e.status === 'partial' && Array.isArray(e.components) && e.components.length > 0)
    .map((e) => ({
      id: e.id ?? e.name,
      failed_component_ids: e.components.filter((c) => c?.status !== 'ready').map((c) => c?.component_id),
    }))
}
