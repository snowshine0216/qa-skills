// skills/qa-browser-test/scripts/lib/run-reporting/testObjectsTableIo.mjs
// I/O boundary for the Test objects table (S5.2): reads <runDir>/test_objects_manifest.json
// and the env inventory named by context/inventory_reuse_manifest.json.env_id, then hands
// everything to the PURE builder in testObjectsTable.mjs. The objects aggregate is supplied
// by the caller — fail-open on the final-report path (reportEnrichment.mjs), fail-closed on
// the repro path (readReportContext below) — so this module never decides that policy.
//
// The inventory read goes through readInventory (skills/strategy-object-inventory) against
// resolveRepoRoot() — the CODE checkout, where the committed env-keyed inventory lives; it
// takes the gitignored `.inventory.lock` and may run its staging recovery (the existing read
// contract). Any failure or a missing env_id yields [] rows, recorded as
// `inventory_lookup: 'unavailable'` — never thrown: the table is report enrichment only.
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { readInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'
import { emptyInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryStore.mjs'
import { buildTestObjectsTable, renderTestObjectsTableMd } from './testObjectsTable.mjs'
import { enrichObjectsManifest } from './objectRecordEnrichment.mjs'

const EMPTY_OBJECTS = { strategy_objects: [], standalone_files: [] }
const SKIPPED = Object.freeze({ rows: [], unresolved_aliases: [], markdown: '', inventory_lookup: 'skipped' })

// Relocated from reproReportBuilder.mjs (identical semantics): any read/parse failure → fallback.
export async function readJsonSafe(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}

// Relocated from reproReportBuilder.mjs: library URL + the first configured user only.
export function envSummary(envJson) {
  const lib = envJson?.envs?.library || {}
  const url = lib.urls?.default ?? ''
  const users = lib.users || {}
  const firstUser = Object.values(users)[0]
  return { url, user: firstUser?.user ?? '' }
}

async function readInventoryRows(runDir) {
  const reuse = await readJsonSafe(join(runDir, 'context', 'inventory_reuse_manifest.json'), null)
  const envId = reuse?.env_id
  if (!envId) return { rows: [], inventory_lookup: 'unavailable' }
  try {
    const inventory = await readInventory(resolveRepoRoot(), envId, emptyInventory({ id: envId }))
    return { rows: inventory?.objects ?? [], inventory_lookup: 'ok' }
  } catch {
    // Enrichment only (S5.2 CI-12): an unreadable inventory must not fail a report; the
    // degrade is recorded on the result as inventory_lookup: 'unavailable'.
    return { rows: [], inventory_lookup: 'unavailable' }
  }
}

export async function loadTestObjectsTable({ runDir, coverageManifest, unitIds = null, objects = null }) {
  if (!coverageManifest) return { ...SKIPPED }
  const testObjectsManifest = await readJson(join(runDir, 'test_objects_manifest.json'), null)
  const inputs = { coverageManifest, testObjectsManifest, objects, unitIds }
  // No bound alias (v1/v3 or an unbound plan) → nothing to enrich; the inventory lock is not taken.
  if (buildTestObjectsTable({ ...inputs, inventoryRows: [] }).rows.length === 0) return { ...SKIPPED }
  const inventory = await readInventoryRows(runDir)
  const { rows, unresolved_aliases } = buildTestObjectsTable({ ...inputs, inventoryRows: inventory.rows })
  return { rows, unresolved_aliases, inventory_lookup: inventory.inventory_lookup, markdown: renderTestObjectsTableMd(rows) }
}

// The repro path's context. readObjectsManifest is the object-provisioning FACADE: it maps
// the benign OBJECTS_MISSING case to null (→ the empty aggregate) and propagates every other
// error (OBJECTS_LAYOUT_AMBIGUOUS, OBJECTS_MIGRATION_REQUIRED, corrupt store) — FAIL-CLOSED,
// exactly the behaviour runReproReport had inline before S5.2.
export async function readReportContext({ runDir, coverageManifest, unitIds }) {
  const manifestObjects = (await readObjectsManifest(runDir)) ?? EMPTY_OBJECTS
  const objects = await enrichObjectsManifest({ runDir, objects: manifestObjects })
  const env = envSummary(await readJsonSafe(join(runDir, 'context', 'environment.json'), {}))
  const testObjects = await loadTestObjectsTable({ runDir, coverageManifest, unitIds, objects })
  return { objects, env, testObjects }
}
