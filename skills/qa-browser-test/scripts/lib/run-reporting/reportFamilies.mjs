// skills/qa-browser-test/scripts/lib/run-reporting/reportFamilies.mjs
// PURE: qbt-report-families/v1 — which source-scenario FAMILY every execution unit
// belongs to, and the human title of that family.
//
// A frozen v2 manifest names 162 browser units for 106 source scenarios; a v3 manifest
// names master + canary units per campaign. Neither the per-unit result files nor the
// task projection carry the family or its title, so every report that wants to say
// "scenario-36 — Save keeps the named editor manipulation …" instead of a bare unit id
// used to re-derive it ad hoc. This is the one derivation: the final report's
// Excluded-by-scope block and per-unit headings (S5.1) and the campaign rollup (S5.3)
// read only the three maps returned here.
//
// Family key: v2 = execution_units[].source_scenario_id; v3 = campaign_id (v3 unit ids
// are `<campaign_id>:<role>` and carry no `--`, so only campaign_id groups a master with
// its canaries); no manifest / unknown unit = scenarioIdOfUnitId(unitId). Title: v2 from
// source_scenarios[].title; v3 from campaigns[].scenario_titles joined by ` | ` — NEVER
// the synthetic display_id; fallback the planned scenario's own title, or null.
import { scenarioIdOfUnitId } from '../scenario-execution/scopeScenarioIds.mjs'

const SCENARIO_KEY = /^scenario-(\d+)$/

// Natural comparator for family keys AND unit ids: numeric on two `scenario-NN` keys, else
// localeCompare with numeric collation, so `scenario-2` precedes `scenario-10` either way.
export function familyKeyCompare(left, right) {
  const l = String(left).match(SCENARIO_KEY)
  const r = String(right).match(SCENARIO_KEY)
  if (l && r) return Number(l[1]) - Number(r[1])
  return String(left).localeCompare(String(right), undefined, { numeric: true })
}

const joinedTitles = (titles) => {
  const kept = (Array.isArray(titles) ? titles : []).filter(Boolean)
  return kept.length > 0 ? kept.join(' | ') : null
}

const titleLookup = (entries, keyOf, titleOf) => new Map(
  (Array.isArray(entries) ? entries : []).map((entry) => [keyOf(entry), titleOf(entry) ?? null]),
)

// One { unit_id, family_key, title } row per manifest unit; the v2 branch is keyed on the
// unit carrying a source_scenario_id, the v3 branch on the manifest's version marker.
function manifestRows(manifest) {
  const isV3 = manifest?.coverage_contract_version === 3
  const sourceTitles = titleLookup(manifest?.source_scenarios, (s) => s.id, (s) => s.title)
  const campaignTitles = titleLookup(manifest?.campaigns, (c) => c.id, (c) => joinedTitles(c.scenario_titles))
  return (manifest?.execution_units ?? []).flatMap((unit) => {
    const unitId = unit.id ?? unit.unit_id
    if (unitId === undefined || unitId === null) return []
    if (unit.source_scenario_id) {
      return [{ unit_id: unitId, family_key: unit.source_scenario_id, title: sourceTitles.get(unit.source_scenario_id) ?? null }]
    }
    if (isV3 && unit.campaign_id) {
      return [{ unit_id: unitId, family_key: unit.campaign_id, title: campaignTitles.get(unit.campaign_id) ?? null }]
    }
    return [{ unit_id: unitId, family_key: scenarioIdOfUnitId(unitId), title: null }]
  })
}

// Planned entries the manifest does not name (v1 runs, or an extra projection entry):
// first-`--`-segment family, the planned entry's own title.
const plannedRows = (plannedScenarios, known) => (Array.isArray(plannedScenarios) ? plannedScenarios : [])
  .filter((s) => s && s.id !== undefined && s.id !== null && !known.has(s.id))
  .map((s) => ({ unit_id: s.id, family_key: scenarioIdOfUnitId(s.id), title: s.title ?? null }))

// First non-null title per family wins; a family every row leaves untitled stays null.
const familyTitlesOf = (rows) => rows.reduce((acc, row) => (
  acc[row.family_key] === undefined || (acc[row.family_key] === null && row.title !== null)
    ? { ...acc, [row.family_key]: row.title }
    : acc
), {})

export function buildReportFamilies({ coverageManifest = null, plannedScenarios = [] } = {}) {
  const fromManifest = manifestRows(coverageManifest)
  const rows = [...fromManifest, ...plannedRows(plannedScenarios, new Set(fromManifest.map((r) => r.unit_id)))]
  const family_titles = familyTitlesOf(rows)
  return {
    unit_families: Object.fromEntries(rows.map((r) => [r.unit_id, r.family_key])),
    family_titles,
    unit_titles: Object.fromEntries(rows.map((r) => [r.unit_id, family_titles[r.family_key] ?? null])),
  }
}
