// I/O orchestration for record / query / sync-run. Wires store + pure cores.
import { readFile, readdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { loadInventory, saveInventory, emptyInventory, inventoryPath } from './inventoryStore.mjs'
import { mergeObjects } from './inventoryMerge.mjs'
import { queryCore } from './queryCore.mjs'
import { resultToInventoryObject } from './resultToInventory.mjs'
import { featureTagsFromFolder } from './scanParser.mjs'
import { withInventoryLock } from './inventoryLock.mjs'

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
  const lockDir = dirname(inventoryPath(repoRoot, envId))
  return withInventoryLock(lockDir, async () => {
    const inv = await loadInventory(repoRoot, envId, emptyInventory({ id: envId }))
    const merged = mergeObjects(inv, [normalized], { scannedAt })
    await saveInventory(repoRoot, envId, merged)
    return { written: true }
  })
}

export async function queryVerb({ repoRoot, envId, filter }) {
  const inv = await loadInventory(repoRoot, envId, emptyInventory({ id: envId }))
  return queryCore(inv, filter)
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

export async function syncRunVerb({ repoRoot, envId, runDir, scannedAt }) {
  const manifest = await readJsonOr(join(runDir, 'objects_to_create.json'), { strategy_objects: [], standalone_files: [] })
  const ctxByName = contextIndex(manifest)
  const objectsDir = join(runDir, 'objects')
  const names = await readdir(objectsDir).catch((e) => { if (e.code === 'ENOENT') return []; throw e })
  const built = []
  for (const name of names) {
    const result = await readJsonOr(join(objectsDir, name, 'result.json'), null)
    if (!result) continue
    const ctx = ctxByName.get(result.object_name) ?? { objectType: 'other', folderPath: null }
    const obj = resultToInventoryObject(result, {
      ...ctx, runId: result.run_id ?? null, objectId: result.location ?? null, capturedAt: scannedAt,
    })
    if (obj) built.push(obj)
  }
  const lockDir = dirname(inventoryPath(repoRoot, envId))
  await withInventoryLock(lockDir, async () => {
    const inv = await loadInventory(repoRoot, envId, emptyInventory({ id: envId }))
    await saveInventory(repoRoot, envId, mergeObjects(inv, built, { scannedAt }))
  })
  return { added: built.length }
}
