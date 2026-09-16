// Stage 5 I/O for qbt-test-objects-decisions/v1: load the decisions + manifest
// pair, apply once per decisions digest (CI-2 events.jsonl guard), and stamp
// changed inventory_reuse_manifest rows with decision_source 'operator'.
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { nowIso, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { appendEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { updateObjectsManifest } from './objectsRepository.mjs'
import { applyTestObjectDecisions } from './testObjectDecisionsApply.mjs'

export {
  TEST_OBJECTS_DECISIONS_STALE,
  TEST_OBJECTS_UNRESOLVED,
  applyTestObjectDecisions,
  decisionStamp,
  impliedDecisionOf,
} from './testObjectDecisionsApply.mjs'

const APPLIED_KIND = 'test_object_decisions_applied'
const DECISIONS_JSON = 'test_objects_decisions.json'
const MANIFEST_JSON = 'test_objects_manifest.json'
const INVENTORY_JSON = join('context', 'inventory_reuse_manifest.json')

/** I/O: both files present, or null (R5 — skip apply entirely). */
export async function loadTestObjectDecisions(runDir) {
  const decisions = await readJson(join(runDir, DECISIONS_JSON), null)
  const manifest = await readJson(join(runDir, MANIFEST_JSON), null)
  if (decisions == null || manifest == null) return null
  return { decisions, manifest }
}

const stampInventoryRows = (rows, aliases) => (rows ?? []).map((row) => (
  aliases.has(row?.name) ? { ...row, decision_source: 'operator' } : row
))

async function rewriteInventoryReuseForChanges(runDir, decisions, changes) {
  if (decisions.decided_by !== 'operator') return
  const aliases = new Set(changes.filter((change) => !change.ignored).map((change) => change.alias))
  if (aliases.size === 0) return
  const path = join(runDir, INVENTORY_JSON)
  const inventory = await readJson(path, null)
  if (!inventory) return
  await writeJsonAtomic(path, {
    ...inventory,
    selected: stampInventoryRows(inventory.selected, aliases),
    rejected: stampInventoryRows(inventory.rejected, aliases),
  })
}

/**
 * I/O: apply decisions at most once per digest. Missing files or a remembered
 * digest return the input aggregate unchanged and write nothing.
 */
export async function applyDecisionsOnce(runDir, aggregate) {
  if (!aggregate) return aggregate
  const loaded = await loadTestObjectDecisions(runDir)
  if (!loaded) return aggregate
  const digest = sha256Bytes(canonicalLeanJson(loaded.decisions))
  const events = await readEvents(runDir)
  if (events.some((event) => event.kind === APPLIED_KIND && event.decisions_sha256 === digest)) {
    return aggregate
  }
  const { aggregate: applied, changes } = applyTestObjectDecisions({
    aggregate, decisions: loaded.decisions, manifest: loaded.manifest,
  })
  const written = changes.length === 0
    ? applied
    : await updateObjectsManifest(runDir, (current) => applyTestObjectDecisions({
      aggregate: current, decisions: loaded.decisions, manifest: loaded.manifest,
    }).aggregate)
  await appendEvent(runDir, {
    kind: APPLIED_KIND,
    stage: 'object_creation',
    attempt: 1,
    id: digest,
    decisions_sha256: digest,
    changes,
    timestamp: nowIso(),
  })
  await rewriteInventoryReuseForChanges(runDir, loaded.decisions, changes)
  return written
}
