// skills/qa-browser-test/scripts/lib/run-reporting/testObjectsTable.mjs
// PURE: qbt-test-objects-row/v1 — the Test objects table both reports carry (S5.2).
//
// The v2 scaffold writes `**Fixture:**` and never `**Uses:**`, so a dossier resolved from
// Uses tokens carried `uses: []` on every 9446 unit (plan F5). Rows here come from the
// frozen MANIFEST BINDINGS instead: the distinct checks[].fixture_name bound to a unit,
// joined to the objects aggregate (strategy_objects ∪ standalone_files), the
// test_objects_manifest rows and their reuse candidates. Identity join order is
// object_result → manifest_current → first reuse-eligible candidate; `open_url` prefers the
// recorded object result, then the env inventory, then clone oid substitution — never invented.
// Inventory rows are read at the I/O boundary (testObjectsTableIo.mjs).
//
// componentViewOf is built HERE from adaptLegacyEntry — reproReportBuilder.mjs imports this
// module and never the reverse (importing its private componentView would close a cycle).
import { adaptLegacyEntry } from '../object-provisioning/legacyObjectAdapter.mjs'
import { familyKeyCompare } from './reportFamilies.mjs'
import { reportObjectMetadata } from './reportObjectMetadata.mjs'

const DEFERRED_CODE = 'EXECUTION_SCOPE_DEFERRED'
const REUSE_DECISIONS = new Set(['reuse_inventory', 'clone_from_inventory'])
const DASH = '—'
const TABLE_HEADER = ['## Test objects', '', '| Scenario | Alias | Role | Title | Object id | Folder | Open |', '|---|---|---|---|---|---|---|']

// `Shared Reports/BCIN-9446` and `/Shared Reports/BCIN-9446/` both → `/Shared Reports/BCIN-9446`.
export function normalizeFolderPath(path) {
  if (typeof path !== 'string') return null
  const trimmed = path.trim().replace(/^\/+|\/+$/g, '')
  return trimmed === '' ? null : `/${trimmed}`
}

const aggregateEntries = (objects) => [...(objects?.strategy_objects ?? []), ...(objects?.standalone_files ?? [])]
const aggregateEntryOf = (objects, alias) => aggregateEntries(objects).find((e) => e?.name === alias) ?? null
const manifestRowOf = (manifest, alias) => (manifest?.rows ?? []).find((r) => r?.alias === alias) ?? null
const isDeferred = ({ entry, row }) => row?.scope === 'deferred' || entry?.status_reason?.code === DEFERRED_CODE
const isClone = ({ entry, row }) => row?.kind === 'clone' || entry?.source === 'clone'

export const rowsForUnit = (rows, unitId) => (rows ?? []).filter((r) => r.unit_id === unitId)

function componentViewOf(entry) {
  const view = adaptLegacyEntry(entry)
  return { components: view.components, ...(view.advisory ? { advisory: view.advisory } : {}) }
}

// (1) the recorded entry URL for its oid; (2) the inventory row; (3) a clone inherits its
// base URL with the LAST matching oid segment swapped; (4) null.
export function resolveOpenUrl({ object_id, inventoryRows = [], baseRow = null, entry = null }) {
  if (!object_id) return null
  if (entry?.object_id === object_id && entry?.open_url) return entry.open_url
  const fromInventory = (inventoryRows ?? []).find((r) => r?.object_id === object_id)?.open_url ?? null
  if (fromInventory) return fromInventory
  if (!baseRow?.open_url || !baseRow.object_id) return null
  const segments = String(baseRow.open_url).split('/')
  const index = segments.map((s) => s.toLowerCase()).lastIndexOf(String(baseRow.object_id).toLowerCase())
  return index < 0 ? null : segments.map((s, i) => (i === index ? object_id : s)).join('/')
}

// First non-null object_id wins; the folder travels with the source that supplied the id.
function resolveIdentity({ entry, row }) {
  if (entry?.object_id) {
    return { object_id: entry.object_id, folder: entry.folder_path ?? entry.target_location ?? null, identity_source: 'object_result' }
  }
  if (row?.current?.object_id) {
    return { object_id: row.current.object_id, folder: row.current.folder_path ?? row.target?.folder_path ?? null, identity_source: 'manifest_current' }
  }
  const candidate = REUSE_DECISIONS.has(row?.decision) ? (row.candidates ?? []).find((c) => c?.reuse_eligible === true) : null
  if (candidate?.object_id) {
    return { object_id: candidate.object_id, folder: candidate.folder_path ?? null, identity_source: 'inventory_candidate' }
  }
  const folder = entry?.folder_path ?? entry?.target_location ?? row?.current?.folder_path ?? row?.target?.folder_path ?? null
  return { object_id: null, folder, identity_source: null }
}

// Evaluated in THIS order: deferred → clone → inventory → created → unresolved.
function sourceOf({ entry, row, deferred, clone }) {
  if (deferred) return 'deferred'
  if (clone) return 'clone'
  if (entry?.reused_from_inventory === true || row?.current?.reused_from_inventory === true) return 'inventory'
  // Legacy boolean `created: true` ≡ status 'created' (objectPendingSelection.mjs convention).
  if (entry?.status === 'created' || entry?.created === true) return 'created'
  return 'unresolved'
}

function kindOf({ entry, row, clone, objects }) {
  if (row?.kind) return row.kind
  if (clone) return 'clone'
  if (!entry) return 'missing'
  return (objects?.standalone_files ?? []).includes(entry) ? 'standalone_file' : 'strategy_object'
}

// Unit-independent resolution of one alias; `baseOf` resolves a clone's base { object_id, open_url }.
function resolveAlias({ alias, objects, testObjectsManifest, inventoryRows, baseOf }) {
  const entry = aggregateEntryOf(objects, alias)
  const row = manifestRowOf(testObjectsManifest, alias)
  const deferred = isDeferred({ entry, row })
  const clone = isClone({ entry, row })
  const cloneOf = row?.clone_of ?? entry?.clone_of ?? null
  const identity = resolveIdentity({ entry, row })
  return {
    alias,
    role: clone ? `clone of ${cloneOf}` : 'base',
    kind: kindOf({ entry, row, clone, objects }),
    object_type: entry?.object_type ?? row?.object_type ?? null,
    title: entry?.name ?? alias,
    object_id: identity.object_id,
    folder_path: normalizeFolderPath(identity.folder),
    open_url: resolveOpenUrl({ object_id: identity.object_id, inventoryRows, baseRow: clone && cloneOf ? baseOf(cloneOf) : null, entry }),
    source: sourceOf({ entry, row, deferred, clone }),
    identity_source: identity.identity_source,
    decision: row?.decision ?? null,
    status: deferred ? 'deferred' : entry?.status ?? row?.current?.status ?? null,
    resolved: identity.object_id !== null,
  }
}

// The formatFixtureLine rule (progressScaffold.mjs): distinct non-null fixture_name of the
// checks bound to the unit. v3 checks carry campaign_id, not unit_id → no aliases.
const aliasesOf = (checks, unitId) => [...new Set(checks.filter((c) => c?.unit_id === unitId && c.fixture_name != null).map((c) => c.fixture_name))]
  .sort((a, b) => String(a).localeCompare(String(b)))

export function buildTestObjectsTable({ coverageManifest = null, testObjectsManifest = null, objects = null, inventoryRows = [], unitIds = null } = {}) {
  const units = coverageManifest?.execution_units ?? []
  const checks = coverageManifest?.checks ?? []
  const sourceOfUnit = new Map(units.map((u) => [u.id, u.source_scenario_id ?? null]))
  const ids = [...new Set(unitIds ?? units.map((u) => u.id).filter((id) => id !== undefined && id !== null))].sort(familyKeyCompare)
  const bindings = ids.flatMap((unitId) => aliasesOf(checks, unitId).map((alias) => ({ unitId, alias })))
  const baseOf = (alias) => {
    const { object_id } = resolveIdentity({ entry: aggregateEntryOf(objects, alias), row: manifestRowOf(testObjectsManifest, alias) })
    return { object_id, open_url: resolveOpenUrl({ object_id, inventoryRows }) }
  }
  const resolutions = new Map([...new Set(bindings.map((b) => b.alias))]
    .map((alias) => [alias, resolveAlias({ alias, objects, testObjectsManifest, inventoryRows, baseOf })]))
  const rows = bindings.map(({ unitId, alias }) => ({ unit_id: unitId, source_scenario_id: sourceOfUnit.get(unitId) ?? null, ...resolutions.get(alias) }))
  const unresolved_aliases = [...new Set(rows.filter((r) => !r.resolved && r.source !== 'deferred').map((r) => r.alias))].sort()
  return { rows, unresolved_aliases }
}

const cell = (value) => (value === null || value === undefined || value === '' ? DASH : String(value).replace(/\|/g, '\\|'))
const openCell = (url) => (url ? `[open](${String(url).replace(/\|/g, '%7C')})` : DASH)
const rowMd = (r) => `| ${cell(r.unit_id)} | ${cell(r.alias)} | ${cell(`${r.role} (${r.source})`)} | ${cell(r.title)} | ${cell(r.object_id)} | ${cell(r.folder_path)} | ${openCell(r.open_url)} |`

export function renderTestObjectsTableMd(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return ''
  return [...TABLE_HEADER, ...rows.map(rowMd), ''].join('\n')
}

// The legacy `**Uses:**` resolution, byte-for-byte reproReportBuilder.resolveUses's rule (kept
// here so this module never imports reproReportBuilder); appended after the bound rows.
function legacyUses(usesTokens, objects) {
  const strat = objects?.strategy_objects ?? []
  const files = objects?.standalone_files ?? []
  return (usesTokens ?? []).map((name) => {
    const so = strat.find((o) => o.name === name)
    if (so) return { name, resolved: true, object_type: so.object_type, target_location: so.target_location, object_id: so.object_id, ...reportObjectMetadata(so), ...componentViewOf(so) }
    const sf = files.find((f) => f.name === name)
    if (sf) return { name, resolved: true, object_type: 'file', path: sf.path, ...reportObjectMetadata(sf), ...componentViewOf(sf) }
    return { name, resolved: false }
  })
}

// Legacy uses shape (name/resolved/object_type/target_location/object_id/components…) PLUS the
// row fields. A resolved row with no aggregate entry (a manifest-only clone) still gets the
// adapter's advisory component view, built from its manifest identity.
function boundUse(row, objects) {
  const entry = aggregateEntryOf(objects, row.alias)
  const view = entry ?? (row.resolved ? { name: row.alias, object_id: row.object_id, status: row.status } : null)
  const metadata = reportObjectMetadata(entry)
  return {
    name: row.alias, resolved: row.resolved, object_type: row.object_type, target_location: row.folder_path, object_id: row.object_id,
    ...(view ? componentViewOf(view) : {}),
    alias: row.alias, role: metadata.role ?? row.role, folder_path: row.folder_path, open_url: row.open_url,
    source_oid: metadata.source_oid ?? row.source_oid ?? null, project_id: metadata.project_id ?? row.project_id ?? null,
    source: row.source, identity_source: metadata.identity_source ?? row.identity_source,
  }
}

export function resolveUnitUses({ unitId, usesTokens = [], objects = null, rows = [] }) {
  const bound = rowsForUnit(rows, unitId).map((row) => boundUse(row, objects))
  const present = new Set(bound.map((u) => u.name))
  return [...bound, ...legacyUses(usesTokens, objects).filter((u) => !present.has(u.name))]
}

// OD-S5-2: re-attach ONLY `open_url` on test_objects[i] and scenarios[i].uses[j], by index,
// after redactEvidenceObject — every other redacted string is left exactly as redacted.
const withOpenUrl = (target, source) => (
  target && typeof target === 'object' && source && Object.hasOwn(source, 'open_url') ? { ...target, open_url: source.open_url } : target
)

export function preserveOpenUrls(redacted, original) {
  if (!redacted || typeof redacted !== 'object') return redacted
  const testObjects = Array.isArray(redacted.test_objects)
    ? { test_objects: redacted.test_objects.map((row, i) => withOpenUrl(row, original?.test_objects?.[i])) }
    : {}
  const scenarios = Array.isArray(redacted.scenarios)
    ? { scenarios: redacted.scenarios.map((s, i) => (Array.isArray(s?.uses)
      ? { ...s, uses: s.uses.map((u, j) => withOpenUrl(u, original?.scenarios?.[i]?.uses?.[j])) }
      : s)) }
    : {}
  return { ...redacted, ...testObjects, ...scenarios }
}
