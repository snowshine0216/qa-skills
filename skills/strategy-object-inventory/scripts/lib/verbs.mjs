// I/O orchestration for record / query / rebuild. Wires the locked repository + pure cores.
// Locking, recovery and shard routing belong to the repository; nothing here locks directly.
import { emptyInventory } from './inventoryStore.mjs'
import { readInventory, updateInventory, rebuildInventory } from './inventoryRepository.mjs'
import { mergeObjects, mergeKey } from './inventoryMerge.mjs'
import { queryCore } from './queryCore.mjs'
import { featureTagsFromFolder } from './scanParser.mjs'
import { inventoryError } from './inventoryErrors.mjs'
import { namingProblems } from './namingContract.mjs'
import { contentRow } from './contentRow.mjs'

// Enforce the data-model invariant at the write boundary: an object whose
// feature_tags are absent/empty derives them from its folder_path, so a created
// object is feature-queryable regardless of entry path (record / scan / hook).
// An explicit non-empty feature_tags list always wins.
export function withDerivedFeatureTags(object) {
  const hasTags = Array.isArray(object.feature_tags) && object.feature_tags.length > 0
  if (hasTags) return object
  const derived = featureTagsFromFolder(object.folder_path ?? null)
  return derived.length ? { ...object, feature_tags: derived } : object
}

// The naming contract (namingContract.mjs) binds rows this verb adds; a row already in the store, or one a
// scan found, keeps its name so it can still be updated.
function assertNamed(inventory, object) {
  if (object.source === 'scanned') return
  const key = mergeKey(object)
  if ((inventory.objects ?? []).some((row) => mergeKey(row) === key)) return
  const problems = namingProblems(object)
  if (problems.length === 0) return
  throw inventoryError('INVENTORY_OBJECT_INVALID', problems.join('; '), { name: object.name, problems })
}

function recordInto(inventory, object, scannedAt) {
  assertNamed(inventory, object)
  return mergeObjects(inventory, [object], { scannedAt })
}

export async function recordVerb({ repoRoot, envId, object, scannedAt }) {
  const normalized = withDerivedFeatureTags(object)
  await updateInventory(repoRoot, envId, emptyInventory({ id: envId }), (inventory) => recordInto(inventory, normalized, scannedAt))
  return { written: true }
}

// Record what a report holds from the definition the app fetched when it opened the report (reportContent.mjs).
export async function recordContentVerb({ repoRoot, envId, definition, name, folder, recordedAt, scannedAt }) {
  let outcome = null
  await updateInventory(repoRoot, envId, emptyInventory({ id: envId }), (inventory) => {
    outcome = contentRow(inventory, { definition, name, folder, recordedAt })
    return recordInto(inventory, withDerivedFeatureTags(outcome.row), scannedAt)
  })
  return { name: outcome.row.name, created: outcome.created }
}

// Repair verb: regenerates metadata.json from the shards after a hand edit or a resolved
// git conflict. See inventoryRebuild.mjs for why this cannot go through the normal path.
export async function rebuildVerb({ repoRoot, envId }) {
  return rebuildInventory(repoRoot, envId)
}

export async function queryVerb({ repoRoot, envId, filter }) {
  return queryCore(await readInventory(repoRoot, envId, emptyInventory({ id: envId })), filter)
}
