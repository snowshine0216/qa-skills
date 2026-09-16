// skills/qa-browser-test/scripts/lib/object-provisioning/testObjectManifestRows.mjs
// Pure row-level projections for the qbt-test-objects-manifest/v1 builder
// (testObjectManifest.mjs): alias collection, bound-unit and inventory-candidate
// joins, and the current/target/evidence projections of one aggregate entry.
// Split out so the builder stays under the 200-line module limit; covered
// through testObjectManifest.test.mjs.
import { entryIdentity } from './inventoryReuseDecision.mjs'

const KIND_BY_COLLECTION = Object.freeze({ standalone_files: 'standalone_file', strategy_objects: 'strategy_object' })
const BINDING_COLLECTIONS = Object.freeze({ iteration_fixture_bindings: 'iteration', acceptance_fixture_bindings: 'acceptance' })
const OPTIONAL_UNIT_FIELDS = Object.freeze(['dimension', 'value', 'surface'])

const listOf = (owner, key) => (Array.isArray(owner?.[key]) ? owner[key] : [])
const aliasKey = (alias) => String(alias).trim().toLowerCase()

const ownedEntries = (aggregate) => Object.entries(KIND_BY_COLLECTION)
  .flatMap(([collection, kind]) => listOf(aggregate, collection)
    .filter((entry) => typeof entry?.name === 'string' && entry.name.trim() !== '')
    .map((entry) => ({ alias: entry.name, kind, entry })))

/**
 * Pure: every alias the manifest must row — aggregate entry names (first wins on
 * an exact or case-insensitive collision, later ones become DUPLICATE_ALIAS
 * warnings) unioned with binding fixture_names — sorted ascending, plus the
 * alias → { kind, entry } index for the owned ones.
 */
export function collectAliases(aggregate) {
  const { owned, duplicates } = ownedEntries(aggregate).reduce((acc, owned) => {
    const key = aliasKey(owned.alias)
    if (acc.owned.has(key)) return { ...acc, duplicates: [...acc.duplicates, owned] }
    return { ...acc, owned: new Map([...acc.owned, [key, owned]]) }
  }, { owned: new Map(), duplicates: [] })
  const entriesByAlias = new Map([...owned.values()].map((row) => [row.alias, row]))
  const bound = Object.keys(BINDING_COLLECTIONS)
    .flatMap((collection) => listOf(aggregate, collection).map((binding) => binding?.fixture_name))
    .filter((name) => typeof name === 'string' && name.trim() !== '')
  const aliases = [...new Set([...entriesByAlias.keys(), ...bound])].sort()
  const duplicateWarnings = duplicates.map(({ alias, kind, entry }) => ({
    code: 'DUPLICATE_ALIAS',
    alias,
    detail: `${kind} ${entry.object_type ?? 'untyped'} entry collides with an earlier alias (first wins)`,
  }))
  return { aliases, entriesByAlias, duplicateWarnings }
}

const projectUnit = (binding, bindingKind) => ({
  source_scenario_id: binding.source_scenario_id ?? null,
  ...Object.fromEntries(OPTIONAL_UNIT_FIELDS.filter((field) => binding[field] !== undefined).map((field) => [field, binding[field]])),
  binding_kind: bindingKind,
})

/** Pure: every iteration/acceptance binding whose fixture_name === alias, projected. */
export function collectBoundUnits(aggregate, alias) {
  return Object.entries(BINDING_COLLECTIONS).flatMap(([collection, bindingKind]) => listOf(aggregate, collection)
    .filter((binding) => binding?.fixture_name === alias)
    .map((binding) => projectUnit(binding, bindingKind)))
}

const decisionIndex = (inventoryManifest) => new Map(
  [...listOf(inventoryManifest, 'selected'), ...listOf(inventoryManifest, 'rejected')]
    .filter((row) => row?.decision)
    .map((row) => [`${entryIdentity(row)}|${row.object_id ?? ''}`, row]),
)

const projectCandidate = (candidate, decided) => ({
  object_id: candidate.object_id ?? null,
  folder_path: candidate.folder_path ?? null,
  reuse_eligible: candidate.reuse_eligible === true,
  capability_evidence: [...(candidate.capability_evidence ?? [])],
  ...(decided ? { decision: decided.decision, decision_source: decided.decision_source ?? null } : {}),
})

/**
 * Pure: inventory candidates joined to the row by entryIdentity or by
 * plan_fixture === alias. A missing or non-valid inventory manifest yields [].
 */
export function matchInventoryCandidates(inventoryManifest, { alias, object_type }) {
  if (!inventoryManifest || inventoryManifest.status !== 'valid') return []
  const rowIdentity = entryIdentity({ object_type, name: alias })
  const decided = decisionIndex(inventoryManifest)
  return listOf(inventoryManifest, 'candidates')
    .filter((candidate) => candidate && (candidate.plan_fixture === alias
      || (candidate.name && candidate.object_type && entryIdentity(candidate) === rowIdentity)))
    .map((candidate) => projectCandidate(candidate, decided.get(`${entryIdentity(candidate)}|${candidate.object_id ?? ''}`)))
}

/** Pure: the { status, object_id, folder_path, source, reused_from_inventory, creation_route } view of an entry. */
export function projectCurrent(entry) {
  if (!entry) return null
  return {
    status: entry.status ?? null,
    object_id: entry.object_id ?? null,
    folder_path: entry.folder_path ?? null,
    source: entry.source ?? null,
    reused_from_inventory: entry.reused_from_inventory === true,
    creation_route: entry.feasibility?.creation_route ?? null,
  }
}

/** Pure: where the object is or will be. */
export function projectTarget(alias, entry) {
  return { name: alias, folder_path: entry?.folder_path ?? entry?.target_location ?? null }
}

const hasVerification = (component) => Boolean(component && (component.verified_at || component.evidence_ref))

/** Pure: 'live' with any verified component, 'advisory' with an object_id only, else 'none'. */
export function evidenceStatusFor(entry) {
  if (!entry) return 'none'
  if (listOf(entry, 'components').some(hasVerification)) return 'live'
  return entry.object_id ? 'advisory' : 'none'
}
