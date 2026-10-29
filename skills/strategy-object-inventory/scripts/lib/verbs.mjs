// I/O orchestration for record / query / rebuild. Wires the locked repository + pure cores.
// Locking, recovery and shard routing belong to the repository; nothing here locks directly.
import { emptyInventory } from './inventoryStore.mjs'
import { readInventory, updateInventory, rebuildInventory } from './inventoryRepository.mjs'
import { mergeObjects } from './inventoryMerge.mjs'
import { queryCore } from './queryCore.mjs'
import { featureTagsFromFolder } from './scanParser.mjs'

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

export async function recordVerb({ repoRoot, envId, object, scannedAt }) {
  const normalized = withDerivedFeatureTags(object)
  await updateInventory(repoRoot, envId, emptyInventory({ id: envId }), (inventory) => mergeObjects(inventory, [normalized], { scannedAt }))
  return { written: true }
}

// Repair verb: regenerates metadata.json from the shards after a hand edit or a resolved
// git conflict. See inventoryRebuild.mjs for why this cannot go through the normal path.
export async function rebuildVerb({ repoRoot, envId }) {
  return rebuildInventory(repoRoot, envId)
}

export async function queryVerb({ repoRoot, envId, filter }) {
  return queryCore(await readInventory(repoRoot, envId, emptyInventory({ id: envId })), filter)
}
