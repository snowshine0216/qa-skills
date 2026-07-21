// I/O orchestration for record / query / sync-run. Wires the locked repository + pure cores.
// Locking, recovery and shard routing belong to the repository; nothing here locks directly.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { emptyInventory } from './inventoryStore.mjs'
import { readInventory, updateInventory, rebuildInventory } from './inventoryRepository.mjs'
import { mergeObjects } from './inventoryMerge.mjs'
import { queryCore } from './queryCore.mjs'
import { resultToInventoryObject } from './resultToInventory.mjs'
import { featureTagsFromFolder } from './scanParser.mjs'

async function readJsonOr(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (e) {
    if (e.code === 'ENOENT') return fallback
    throw e
  }
}

// Enforce the data-model invariant at the write boundary: an object whose
// feature_tags are absent/empty derives them from its folder_path, so a created
// object is feature-queryable regardless of entry path (record / sync-run / hook).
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

function contextIndex(manifest) {
  const entries = [...(manifest.strategy_objects ?? []), ...(manifest.standalone_files ?? [])]
  return new Map(entries.map((e) => {
    const folderPath = e.target_location ?? e.target_path ?? null
    return [e.name, {
      objectType: e.object_type ?? 'other',
      folderPath,
      featureTags: e.feature_tags ?? featureTagsFromFolder(folderPath),
    }]
  }))
}

// Read the whole run directory BEFORE taking the lock: this is slow, unbounded I/O and
// must not run inside the repository transaction.
async function readRunObjects({ runDir, scannedAt }) {
  const manifest = await readJsonOr(join(runDir, 'objects_to_create.json'), { strategy_objects: [], standalone_files: [] })
  const ctxByName = contextIndex(manifest)
  const objectsDir = join(runDir, 'objects')
  const names = await readdir(objectsDir).catch((e) => { if (e.code === 'ENOENT') return []; throw e })
  const results = await Promise.all(names.map((name) => readJsonOr(join(objectsDir, name, 'result.json'), null)))
  return results.filter(Boolean).map((result) => {
    const ctx = ctxByName.get(result.object_name) ?? { objectType: 'other', folderPath: null }
    return resultToInventoryObject(result, {
      ...ctx, runId: result.run_id ?? null, objectId: result.location ?? null, capturedAt: scannedAt,
    })
  }).filter(Boolean)
}

export async function syncRunVerb({ repoRoot, envId, runDir, scannedAt }) {
  const built = await readRunObjects({ runDir, scannedAt })
  await updateInventory(repoRoot, envId, emptyInventory({ id: envId }), (inventory) => mergeObjects(inventory, built, { scannedAt }))
  return { added: built.length }
}
