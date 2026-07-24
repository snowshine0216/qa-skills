// Best-effort Stage-5 hook: record a successfully-created object into the env inventory.
// NON-FATAL — never throws; a missing/disabled inventory never blocks a run.
import { envIdFromUrl } from '../../../../../lib/env-id.mjs'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { resultToInventoryObject } from '../../../../strategy-object-inventory/scripts/lib/resultToInventory.mjs'
import { featureTagsFromFolder } from '../../../../strategy-object-inventory/scripts/lib/scanParser.mjs'
import { readObjectsManifest } from './objectsManifest.mjs'
import { readyComponentIds } from './componentReadiness.mjs'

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

// Checklist 2 / Task 7 (release, fix A4) — a `partial` object with at least one verified
// `ready` component is ALSO worth syncing: that specific capability was live-verified, even
// though the object as a whole never reached `created`. `resultToInventoryObject` itself is
// untouched (its own `status !== 'created'` gate stays pinned by its own test suite) — the
// hook instead calls it with `{ ...result, status: 'created' }`, scoping the sync to exactly
// the ready component(s) via `capabilities`, never asserting the whole object was created.
function isSyncEligible(result, readyIds) {
  return result.status === 'created' || (result.status === 'partial' && readyIds.length > 0)
}

export async function maybeRecordToInventory({ runDir, unitId, result, repoRoot, env = process.env }) {
  try {
    if (env.QA_OBJECT_INVENTORY_SYNC === '0') return { recorded: false, reason: 'disabled' }
    if (!result) return { recorded: false, reason: 'not-created' }

    const hasComponents = Array.isArray(result.components) && result.components.length > 0
    const readyIds = hasComponents ? readyComponentIds(result) : []
    if (!isSyncEligible(result, readyIds)) return { recorded: false, reason: 'not-created' }

    const url = env.QA_BI_DEFAULT_URL || env.QA_LIBRARY_DEFAULT_URL
    if (!url) return { recorded: false, reason: 'no-env-url' }
    const envId = envIdFromUrl(url)
    const ctx = await readManifestContext(runDir, result.object_name ?? unitId)
    // Advisory-only (no components[] at all) records never assert a live-verified identity —
    // the cached `location` is an un-backed claim (classifyAdvisoryClaims) and must not flip
    // `deep` true on its own. A component-aware record (created or partial-with-ready) DOES
    // carry live evidence, so its location/capabilities are trustworthy inputs.
    const objectId = hasComponents ? (result.location ?? null) : null
    // Two independent LIVE-verified capability sources, unioned: ready component ids
    // (checklist 2 — each backed by a structured verification record) and v3
    // `observed_capabilities` (the feedbackRecorder probe gate is their sole producer;
    // unsupported/failed probes never reach here). Neither is a cached claim.
    const observed = Array.isArray(result.observed_capabilities) ? result.observed_capabilities : []
    const capabilities = [...new Set([...readyIds, ...observed])]
    const obj = resultToInventoryObject(
      { ...result, status: 'created' },
      { ...ctx, runId: result.run_id ?? null, objectId, capabilities, capturedAt: new Date().toISOString() },
    )
    if (!obj) return { recorded: false, reason: 'not-created' }
    await recordVerb({ repoRoot, envId, object: obj, scannedAt: obj.captured_at })
    return { recorded: true }
  } catch (err) {
    return { recorded: false, reason: err.message }
  }
}
