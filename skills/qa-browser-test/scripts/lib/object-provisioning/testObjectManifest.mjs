// skills/qa-browser-test/scripts/lib/object-provisioning/testObjectManifest.mjs
// Pure builder for qbt-test-objects-manifest/v1: one human-reviewable row per
// fixture alias (bound scenarios, access mode, inventory candidates, default
// decision) computed from the objects aggregate, the inventory reuse manifest
// and the parsed plan scenarios. Nothing here touches disk; the Stage 2.7
// handler (S1.3) reads the inputs and writes the result. The digest helper is
// the ONE dialect every decisions consumer (S1.2, S1.4, S1.5) shares.
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { deriveAccessMode } from './accessMode.mjs'
import {
  collectAliases,
  collectBoundUnits,
  evidenceStatusFor,
  matchInventoryCandidates,
  projectCurrent,
  projectTarget,
} from './testObjectManifestRows.mjs'

export { collectBoundUnits, matchInventoryCandidates }

export const KNOWN_DECISIONS = Object.freeze(['reuse_inventory', 'create_new', 'operator_provided', 'unresolved'])

const SHARED_MUTATION_THRESHOLD = 3

const digestOrNull = (value) => (value === null || value === undefined ? null : sha256Bytes(canonicalLeanJson(value)))
const distinct = (values) => [...new Set(values)]

/**
 * Pure: 'reuse_inventory' when the entry is already reused from inventory;
 * 'unresolved' for a missing alias or a non-reused entry that has at least one
 * inventory candidate; otherwise 'create_new'.
 */
export function defaultDecisionFor({ kind, entry, candidates }) {
  if (entry?.reused_from_inventory === true) return 'reuse_inventory'
  if (kind === 'missing') return 'unresolved'
  if ((candidates ?? []).length > 0) return 'unresolved'
  return 'create_new'
}

const scenarioIndex = (scenarios) => new Map((Array.isArray(scenarios) ? scenarios : [])
  .filter((scenario) => scenario?.id)
  .map((scenario) => [scenario.id, scenario]))

const mutatingScenarioIds = (boundUnits, scenariosById) => distinct(boundUnits.map((unit) => unit.source_scenario_id))
  .filter((id) => deriveAccessMode({ scenario: scenariosById.get(id) }) === 'mutate')

const rowWarnings = ({ alias, kind, access, mutatingCount }) => [
  ...(kind === 'missing' ? [{ code: 'MISSING_FIXTURE', alias, detail: 'bound by a scenario but absent from objects_to_create' }] : []),
  ...(access === 'mutate' && mutatingCount > SHARED_MUTATION_THRESHOLD
    ? [{ code: 'SHARED_MUTABLE_FIXTURE', alias, detail: `${mutatingCount} distinct scenarios mutate this shared fixture` }]
    : []),
]

const buildRow = ({ alias, owned, aggregate, inventoryManifest, scenariosById }) => {
  const kind = owned?.kind ?? 'missing'
  const entry = owned?.entry ?? null
  const boundUnits = collectBoundUnits(aggregate, alias)
  const mutatingCount = mutatingScenarioIds(boundUnits, scenariosById).length
  const access = mutatingCount > 0 ? 'mutate' : 'read'
  const candidates = matchInventoryCandidates(inventoryManifest, { alias, object_type: entry?.object_type })
  const defaultDecision = defaultDecisionFor({ kind, entry, candidates })
  return {
    alias,
    kind,
    object_type: entry?.object_type ?? null,
    access,
    isolation: 'shared',
    bound_units: boundUnits,
    bound_scenario_count: distinct(boundUnits.map((unit) => unit.source_scenario_id)).length,
    mutating_scenario_count: mutatingCount,
    candidates,
    current: projectCurrent(entry),
    target: projectTarget(alias, entry),
    evidence_status: evidenceStatusFor(entry),
    default_decision: defaultDecision,
    decision: defaultDecision,
    decision_source: 'default',
    warnings: rowWarnings({ alias, kind, access, mutatingCount }),
  }
}

const summarize = (rows) => ({
  rows: rows.length,
  reuse_inventory: rows.filter((row) => row.decision === 'reuse_inventory').length,
  create_new: rows.filter((row) => row.decision === 'create_new').length,
  unresolved: rows.filter((row) => row.decision === 'unresolved').length,
  mutating: rows.filter((row) => row.access === 'mutate').length,
})

const accessWarnings = (scenarios) => (Array.isArray(scenarios) && scenarios.length > 0
  ? []
  : [{ code: 'ACCESS_MODE_UNAVAILABLE', detail: 'no plan scenarios were available; every row defaults to access read' }])

/**
 * Pure, deterministic, input-preserving: the qbt-test-objects-manifest/v1
 * document for one run. Rows are alias-ascending, one per alias in the union of
 * aggregate entry names and binding fixture_names.
 */
export function buildTestObjectManifest({ aggregate, inventoryManifest, scenarios, runId, generatedAt }) {
  const { aliases, entriesByAlias, duplicateWarnings } = collectAliases(aggregate)
  const scenariosById = scenarioIndex(scenarios)
  const rows = aliases.map((alias) => buildRow({
    alias, owned: entriesByAlias.get(alias), aggregate, inventoryManifest, scenariosById,
  }))
  return {
    schema_version: 1,
    run_id: runId ?? null,
    generated_at: generatedAt ?? null,
    source: {
      objects_sha256: digestOrNull(aggregate),
      inventory_reuse_sha256: digestOrNull(inventoryManifest),
      scenarios_sha256: digestOrNull(scenarios),
    },
    rows,
    warnings: [...accessWarnings(scenarios), ...duplicateWarnings, ...rows.flatMap((row) => row.warnings)],
    summary: summarize(rows),
  }
}

/** Pure: the single manifest digest dialect — sha256 over canonical lean JSON. */
export function testObjectManifestDigest(manifest) {
  return sha256Bytes(canonicalLeanJson(manifest))
}
