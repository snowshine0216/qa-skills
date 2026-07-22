import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import {
  readObjectsManifest as repoReadObjectsManifest,
  replaceObjectsManifest,
  updateObjectsManifest,
  updateObjectsManifestLocked,
  qualifiedObjectKey,
  resolveQualifiedObject,
} from './objectsRepository.mjs'

export const STATUSES = ['pending', 'in_progress', 'created', 'partial', 'failed']

// The set of statuses that mean an object has been handled (success, partial, or definitively failed).
// Anything NOT in this set is considered non-terminal at handoff.
const HANDOFF_TERMINAL = new Set(['created', 'partial', 'failed'])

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

// Transitional alias: objectsRepository.mjs owns the legacy write under the
// name `replaceObjectsManifest`; this module keeps exporting it as
// `writeObjectsManifest` for caller compatibility.
export const writeObjectsManifest = replaceObjectsManifest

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
// lock (atomicUnitCommit.mjs's commitUnitLocked/commitCheckLocked).
export function updateObjectStatusLocked(runDir, transform) {
  return applyObjectStatusUpdate(updateObjectsManifestLocked, runDir, transform)
}

// I/O: object-status mutation for a caller that does NOT already hold the
// commit lock — acquires it itself (reconciler.mjs's unlocked callers).
export function updateObjectStatus(runDir, transform) {
  return applyObjectStatusUpdate(updateObjectsManifest, runDir, transform)
}

const RUNTIME_TERMINAL = new Set(['in_progress', 'created', 'partial', 'failed'])

export function updateEntryStatus(manifest, idOrName, fields) {
  if (isSubObjectV1(manifest)) {
    if (fields.status !== undefined && !isValidStatus(fields.status)) {
      throw new Error(`updateEntryStatus: invalid status "${fields.status}"`)
    }
    if (!manifest.objects.some((o) => o.id === idOrName)) {
      throw new Error(`updateEntryStatus: unknown object id "${idOrName}"`)
    }
    const objects = manifest.objects.map((o) => (o.id === idOrName ? { ...o, ...fields } : o))
    return { ...manifest, objects }
  }
  if (fields.status !== undefined && !isValidStatus(fields.status)) {
    throw new Error(`updateEntryStatus: invalid status "${fields.status}"`)
  }
  const replace = (arr) => arr.map((e) => e.name === idOrName ? { ...e, ...fields } : e)
  const strategy_objects = replace(manifest.strategy_objects || [])
  const standalone_files = replace(manifest.standalone_files || [])
  return { ...manifest, strategy_objects, standalone_files }
}

export function summarizeStatus(manifest) {
  if (isSubObjectV1(manifest)) {
    const counts = { total: manifest.objects.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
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
  const counts = { total: all.length, pending: 0, in_progress: 0, created: 0, partial: 0, failed: 0 }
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
