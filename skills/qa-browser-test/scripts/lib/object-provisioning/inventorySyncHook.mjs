// Best-effort Stage-5 hook: record a successfully-created object into the env inventory.
// NON-FATAL — never throws; a missing/disabled inventory never blocks a run.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { envIdFromUrl } from '../../../../../lib/env-id.mjs'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { resultToInventoryObject } from '../../../../strategy-object-inventory/scripts/lib/resultToInventory.mjs'
import { featureTagsFromFolder } from '../../../../strategy-object-inventory/scripts/lib/scanParser.mjs'

async function readManifestContext(runDir, objectName) {
  try {
    const raw = JSON.parse(await readFile(join(runDir, 'objects_to_create.json'), 'utf8'))
    const all = [...(raw.strategy_objects ?? []), ...(raw.standalone_files ?? [])]
    const entry = all.find((e) => e.name === objectName)
    const folderPath = entry?.target_location ?? entry?.target_path ?? null
    return {
      objectType: entry?.object_type ?? 'other',
      folderPath,
      featureTags: entry?.feature_tags ?? featureTagsFromFolder(folderPath),
    }
  } catch (err) {
    // A missing manifest is normal (silent); a malformed one silently under-tags
    // the recorded object, so leave a breadcrumb to make it debuggable.
    if (err?.code !== 'ENOENT') {
      console.warn(`[inventory-sync] manifest unreadable for ${objectName}: ${err.message}`)
    }
    return { objectType: 'other', folderPath: null, featureTags: [] }
  }
}

export async function maybeRecordToInventory({ runDir, unitId, result, repoRoot, env = process.env }) {
  try {
    if (env.QA_OBJECT_INVENTORY_SYNC === '0') return { recorded: false, reason: 'disabled' }
    if (!result || result.status !== 'created') return { recorded: false, reason: 'not-created' }
    const url = env.QA_BI_DEFAULT_URL || env.QA_LIBRARY_DEFAULT_URL
    if (!url) return { recorded: false, reason: 'no-env-url' }
    const envId = envIdFromUrl(url)
    const ctx = await readManifestContext(runDir, result.object_name ?? unitId)
    const obj = resultToInventoryObject(result, {
      ...ctx, runId: result.run_id ?? null, objectId: result.location ?? null,
      capturedAt: new Date().toISOString(),
    })
    if (!obj) return { recorded: false, reason: 'not-created' }
    await recordVerb({ repoRoot, envId, object: obj, scannedAt: obj.captured_at })
    return { recorded: true }
  } catch (err) {
    return { recorded: false, reason: err.message }
  }
}
