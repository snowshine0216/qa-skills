// Best-effort Stage-5 hook: record a successfully-created object into the env inventory.
// NON-FATAL — never throws; a missing/disabled inventory never blocks a run.
import { envIdFromUrl } from '../../../../../lib/env-id.mjs'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { resultToInventoryObject } from '../../../../strategy-object-inventory/scripts/lib/resultToInventory.mjs'
import { featureTagsFromFolder } from '../../../../strategy-object-inventory/scripts/lib/scanParser.mjs'
import { readObjectsManifest } from './objectsManifest.mjs'

const EMPTY_CONTEXT = { objectType: 'other', folderPath: null, featureTags: [] }

async function readManifestContext(runDir, objectName) {
  // readObjectsManifest resolves missing (no manifest at all — the normal, silent
  // case) to null; a present-but-malformed manifest still throws, so it lands in the
  // catch below and leaves a breadcrumb instead of silently under-tagging the object.
  const raw = await readObjectsManifest(runDir).catch((err) => {
    console.warn(`[inventory-sync] manifest unreadable for ${objectName}: ${err.message}`)
    return null
  })
  if (!raw) return EMPTY_CONTEXT
  const all = [...(raw.strategy_objects ?? []), ...(raw.standalone_files ?? [])]
  const entry = all.find((e) => e.name === objectName)
  const folderPath = entry?.target_location ?? entry?.target_path ?? null
  return {
    objectType: entry?.object_type ?? 'other',
    folderPath,
    featureTags: entry?.feature_tags ?? featureTagsFromFolder(folderPath),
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
    // Task 7 (coverage-contract v3): observed capabilities ride along ONLY when
    // the run actually exercised them on a successfully-created object (the
    // feedbackRecorder gate — inventoryCandidateForProbe — is the sole producer
    // of observed_capabilities; unsupported/failed probes never reach here).
    const obj = resultToInventoryObject(result, {
      ...ctx, runId: result.run_id ?? null, objectId: result.location ?? null,
      capabilities: Array.isArray(result.observed_capabilities) ? result.observed_capabilities : [],
      capturedAt: new Date().toISOString(),
    })
    if (!obj) return { recorded: false, reason: 'not-created' }
    await recordVerb({ repoRoot, envId, object: obj, scannedAt: obj.captured_at })
    return { recorded: true }
  } catch (err) {
    return { recorded: false, reason: err.message }
  }
}
