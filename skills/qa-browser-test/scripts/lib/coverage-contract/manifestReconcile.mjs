// Pure: reconcile a task.json projection (`scenarios[]`) against the frozen coverage
// manifest's browser execution units (fix A1). Unsupported units (`kind !==
// 'browser'`) are never expected in the projection — only browser units carry a
// projection entry. Neither function performs I/O or mutates its inputs.

// Ordered browser-unit view of a manifest, manifest order preserved throughout.
function manifestBrowserUnits(manifest) {
  return (manifest?.execution_units || []).filter((unit) => unit.kind === 'browser')
}

// Group projection entries by id, preserving first-to-last projection order per id.
function groupById(scenarios) {
  const grouped = new Map()
  for (const entry of scenarios || []) {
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
  const browserUnits = manifestBrowserUnits(manifest)
  const browserUnitIds = new Set(browserUnits.map((unit) => unit.id))
  const grouped = groupById(scenarios)

  const missing = browserUnits.filter((unit) => !grouped.has(unit.id)).map((unit) => unit.id)
  const duplicates = browserUnits.filter((unit) => (grouped.get(unit.id) || []).length > 1).map((unit) => unit.id)

  const projectionIds = (scenarios || []).map((entry) => entry.id)
  const extra = orderedUniqueIds(projectionIds.filter((id) => !browserUnitIds.has(id)))

  return { ok: missing.length === 0 && extra.length === 0 && duplicates.length === 0, missing, extra, duplicates }
}

// A seeded pending entry for a browser unit missing from the projection, sourced
// from its scenario's title/priority (never fabricated).
function seedPendingEntry(unit, scenarioLookup) {
  const source = scenarioLookup.get(unit.source_scenario_id)
  return { id: unit.id, title: source?.title, priority: source?.priority, status: 'pending' }
}

/**
 * Rebuild a manifest-ordered projection: one entry per browser unit. Existing
 * entries are preserved verbatim (status/steps_pass intact); a unit missing from the
 * projection is seeded pending; a duplicated id collapses to its first occurrence,
 * quarantining the later ones; an id absent from the manifest browser-unit set is an
 * extra and is quarantined verbatim (never included in `scenarios`).
 */
export function materializeProjection({ manifest, scenarios }) {
  const browserUnits = manifestBrowserUnits(manifest)
  const browserUnitIds = new Set(browserUnits.map((unit) => unit.id))
  const scenarioLookup = new Map((manifest?.source_scenarios || []).map((s) => [s.id, s]))
  const grouped = groupById(scenarios)

  const materialized = browserUnits.map((unit) => {
    const entries = grouped.get(unit.id)
    return entries && entries.length > 0 ? entries[0] : seedPendingEntry(unit, scenarioLookup)
  })

  const quarantined = (scenarios || []).filter((entry) => {
    if (!browserUnitIds.has(entry.id)) return true
    return grouped.get(entry.id)[0] !== entry
  })

  return { scenarios: materialized, quarantined }
}
