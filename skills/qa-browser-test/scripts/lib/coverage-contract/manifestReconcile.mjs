// Pure: reconcile a task.json projection (`scenarios[]`) against the frozen coverage
// manifest's browser execution units (fix A1). Unsupported units (`kind !==
// 'browser'`) are never expected in the projection — only browser units carry a
// projection entry. Neither function performs I/O or mutates its inputs.
//
// SCOPE: this module is coverage-contract **v2** identity machinery, and only v2.
// A coverage-contract v3 manifest (executionContractV3.mjs's buildV3Manifest) is a
// structurally different artifact: its `execution_units` are named by CAMPAIGN under
// `unit_id` (`campaign_00000001:master`), never `id`, and none of them carries the
// `kind: 'browser'` tag this module filters on. Fed through the functions below, a v3
// manifest therefore reads as "owns zero units" — which made every caller (reconcileFromDisk,
// showStatus, finalReportBuilder) wipe or quarantine the whole v3 projection. v3 owns its
// unit identity end-to-end in coverage-contract/v3ExecutionRuntime.mjs, so every entry
// point here degrades to an explicit no-op for it (see isV3Manifest) rather than pretending
// to be its authority.

/**
 * Pure: is `manifest` a coverage-contract v3 frozen manifest — i.e. NOT this module's
 * to project? Deliberately keyed on the explicit `coverage_contract_version: 3` marker
 * rather than "anything that is not 2", so a legacy frozen v2 manifest that predates the
 * version marker keeps taking the v2 path exactly as before. Exported so the one caller
 * that reaches past this module's API into manifestBrowserUnits (unit-commit/reconciler.mjs's
 * orphan-result quarantine) asks the same question in the same words.
 */
export function isV3Manifest(manifest) {
  return manifest?.coverage_contract_version === 3
}

// Ordered browser-unit view of a manifest, manifest order preserved throughout.
// Exported (duplication fix, review follow-up Task 2) so callers that need the same
// browser-unit-id set — e.g. reconciler.mjs's orphan-result quarantine check — reuse
// this single source of truth instead of re-deriving the filter inline.
export function manifestBrowserUnits(manifest) {
  return (manifest?.execution_units || []).filter((unit) => unit.kind === 'browser')
}

// Pure: the projection entries that carry an id at all. A null/undefined hole (hand-edited
// or truncated task.json) has nothing to reconcile against, and this module's whole contract
// is to degrade rather than crash on a damaged projection — so holes are dropped here, once,
// instead of raising a raw TypeError out of `entry.id` in every consumer below.
function withIds(scenarios) {
  return (scenarios || []).filter(Boolean)
}

// Group projection entries by id, preserving first-to-last projection order per id.
function groupById(scenarios) {
  const grouped = new Map()
  for (const entry of withIds(scenarios)) {
    grouped.set(entry.id, [...(grouped.get(entry.id) || []), entry])
  }
  return grouped
}

// Dedup while preserving first-occurrence order — used for the `extra` id list.
function orderedUniqueIds(ids) {
  const seen = new Set()
  const unique = []
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    unique.push(id)
  }
  return unique
}

/**
 * Compare a projection's entries against the manifest's ordered browser-unit ID set.
 * `missing` follows manifest order; `extra` follows projection (first-occurrence)
 * order; `duplicates` lists each manifest-known ID repeated in the projection once,
 * in manifest order. `ok` is true iff all three are empty.
 */
export function diagnoseProjection({ manifest, scenarios }) {
  // v3 projections are not this module's to diagnose — see the SCOPE note above.
  // "No drift" is the honest answer: the v3 runtime, not this module, decides whether
  // a v3 projection matches its manifest.
  if (isV3Manifest(manifest)) return { ok: true, missing: [], extra: [], duplicates: [] }
  const browserUnits = manifestBrowserUnits(manifest)
  const browserUnitIds = new Set(browserUnits.map((unit) => unit.id))
  const grouped = groupById(scenarios)

  const missing = browserUnits.filter((unit) => !grouped.has(unit.id)).map((unit) => unit.id)
  const duplicates = browserUnits.filter((unit) => (grouped.get(unit.id) || []).length > 1).map((unit) => unit.id)

  const projectionIds = withIds(scenarios).map((entry) => entry.id)
  const extra = orderedUniqueIds(projectionIds.filter((id) => !browserUnitIds.has(id)))

  return { ok: missing.length === 0 && extra.length === 0 && duplicates.length === 0, missing, extra, duplicates }
}

// A seeded pending entry for a browser unit missing from the projection, sourced
// from its scenario's title/priority (never fabricated). `knownStatuses` (skipped-unit
// seeding fidelity fix, review follow-up Task 2), when it carries an entry for this
// unit's id, overrides the seeded status — e.g. a v2 unit that carried `status:
// 'skipped'` in the raw pre-partition test_progress.md but was excluded from the
// projection by partitionExecutableScenarios must seed 'skipped', not 'pending'.
function seedPendingEntry(unit, scenarioLookup, knownStatuses) {
  const source = scenarioLookup.get(unit.source_scenario_id)
  const status = knownStatuses?.get(unit.id) ?? 'pending'
  return { id: unit.id, title: source?.title, priority: source?.priority, status }
}

/**
 * Rebuild a manifest-ordered projection: one entry per browser unit. Existing
 * entries are preserved verbatim (status/steps_pass intact); a unit missing from the
 * projection is seeded pending (or, when `knownStatuses` names its true pre-partition
 * status, seeded with that status instead — never applied to a unit already present in
 * the projection); a duplicated id collapses to its first occurrence, quarantining the
 * later ones; an id absent from the manifest browser-unit set is an extra and is
 * quarantined verbatim (never included in `scenarios`); a null/undefined hole carries no
 * id to reconcile against and is dropped (see withIds).
 */
export function materializeProjection({ manifest, scenarios, knownStatuses = null }) {
  // v3: pass the projection through verbatim — see the SCOPE note above. Materializing
  // against a v3 manifest would empty it (no unit carries `kind: 'browser'`), and seeding
  // from v3 units is not possible either: this module's seedPendingEntry can only fabricate
  // {id, title, priority, status}, while a v3 entry additionally carries the `v3` block the
  // campaign scheduler dispatches on. Only v3DispatchProjection.mjs may build those.
  if (isV3Manifest(manifest)) return { scenarios: scenarios || [], quarantined: [] }
  const browserUnits = manifestBrowserUnits(manifest)
  const browserUnitIds = new Set(browserUnits.map((unit) => unit.id))
  const scenarioLookup = new Map((manifest?.source_scenarios || []).map((s) => [s.id, s]))
  const grouped = groupById(scenarios)

  const materialized = browserUnits.map((unit) => {
    const entries = grouped.get(unit.id)
    return entries && entries.length > 0 ? entries[0] : seedPendingEntry(unit, scenarioLookup, knownStatuses)
  })

  const quarantined = withIds(scenarios).filter((entry) => {
    if (!browserUnitIds.has(entry.id)) return true
    return grouped.get(entry.id)[0] !== entry
  })

  return { scenarios: materialized, quarantined }
}

// Stable error code for assertUnitInManifest's thrown error — exported so callers can
// branch on `error.code` without string-matching the message.
export const UNIT_NOT_IN_MANIFEST = 'UNIT_NOT_IN_MANIFEST'

/**
 * Pure: throw a typed error (`.code = UNIT_NOT_IN_MANIFEST`) when `unitId` does not name
 * one of the manifest's browser execution units — the frozen manifest is the unit-identity
 * authority (fix A1), so a mutating call site (e.g. workflowState.mjs's updateScenarioStatus)
 * uses this to reject a write against an id the manifest does not recognize, rather than
 * silently no-op'ing on an untyped `.map` miss. A non-browser (`kind !== 'browser'`) unit id
 * is rejected too — only browser units are ever expected to carry a projection entry.
 * No-op (returns undefined) when `unitId` is a known browser unit.
 */
export function assertUnitInManifest({ manifest, unitId }) {
  // v3 unit identity is asserted by coverage-contract/v3ManifestIntegrity.mjs against the
  // frozen v3 manifest, not here — see the SCOPE note above. Rejecting a legitimate
  // `campaign_...:master` id merely because it is not a v2 browser unit would be a false
  // positive, so this guard stands down for v3.
  if (isV3Manifest(manifest)) return
  const browserUnitIds = new Set(manifestBrowserUnits(manifest).map((unit) => unit.id))
  if (browserUnitIds.has(unitId)) return
  const error = new Error(
    `UNIT_NOT_IN_MANIFEST: "${unitId}" is not a browser execution unit in the frozen coverage manifest`,
  )
  error.code = UNIT_NOT_IN_MANIFEST
  throw error
}
