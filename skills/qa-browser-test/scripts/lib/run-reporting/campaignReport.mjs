// skills/qa-browser-test/scripts/lib/run-reporting/campaignReport.mjs
// PURE: qbt-campaign-report/v1 — the feature-level rollup over every run under
// `output/qa-browser-test/<KEY>/runs/`, one row per source-scenario FAMILY.
//
// A key like BCIN-9446 accumulates runs and continuation segments, and the question the
// operator asks is "which scenarios still need a run, and what did the newest attempt say?"
// — not a 162-row unit listing per run. Rows are keyed by the same family key the final
// report uses (reportFamilies.mjs); the latest status is the WORST of the family's units in
// the ACTIVE run whose unit completed most recently; provenance names that run and the
// segment that first ADMITTED the unit (`added_ids`, XS-7). Invalidated runs are listed
// apart and contribute nothing. Deterministic: the same model renders byte-identically, and
// two collects over unchanged inputs differ only in `generated_at`. Nothing here reads disk
// — inputs come from campaignReportIo.mjs (collectCampaignInputs).
import { buildReportFamilies, familyKeyCompare } from './reportFamilies.mjs'
import { countScenarioStatuses } from './finalReportScenarios.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'

// Worst-first. An off-enum result status resolves to 'blocked' before ranking.
export const CAMPAIGN_STATUS_PRECEDENCE = Object.freeze(['fail', 'blocked', 'unsupported', 'pass'])

const isActive = (run) => run?.classification?.state === 'active'
const rankOf = (status) => CAMPAIGN_STATUS_PRECEDENCE.indexOf(status)
const worstStatus = (left, right) => (rankOf(right) < rankOf(left) ? right : left)
// ISO-8601 instants compare lexically; a null instant is older than any real one.
const isNewer = (candidate, incumbent) => candidate != null && (incumbent == null || candidate > incumbent)

// Every result unit is appended to the planned set so an id the manifest never named still
// lands in a family through reportFamilies' scenarioIdOfUnitId fallback (title null).
const familiesOf = (run) => buildReportFamilies({
  coverageManifest: run.manifest ?? null,
  plannedScenarios: [
    ...(run.task?.scenarios ?? []),
    ...(run.results ?? []).map((r) => ({ id: r.scenario_id, title: null })),
  ],
})

// The segment that first admitted the unit to the union — `added_ids` is the unit-level
// field; `added_scenario_ids` is its family projection and is not consumed. Default 1.
const segmentOf = (scope, unitId) => (scope?.segments ?? [])
  .find((segment) => (segment?.added_ids ?? []).includes(unitId))?.index ?? 1

const unitObservation = (run, result) => ({
  status: resolveScenarioStatus(result.status).status,
  completed_at: result.completed_at ?? run.unit_completed_at?.[result.scenario_id] ?? null,
  segment: segmentOf(run.scope, result.scenario_id),
})

// Worst status over the family's units; the instant (and its segment) of the newest unit.
const foldUnit = (family, unit) => (family == null ? unit : {
  status: worstStatus(family.status, unit.status),
  ...(isNewer(unit.completed_at, family.completed_at)
    ? { completed_at: unit.completed_at, segment: unit.segment }
    : { completed_at: family.completed_at, segment: family.segment }),
})

const fixturesOf = (run, families, familyKey) => [...new Set((run.manifest?.checks ?? [])
  .filter((check) => check?.fixture_name != null && families.unit_families[check.unit_id] === familyKey)
  .map((check) => check.fixture_name))].sort()

// One observation per family that has at least one REAL result in this active run.
function familyObservations(run) {
  const families = familiesOf(run)
  const folded = (run.results ?? [])
    .filter((result) => result?.scenario_id != null)
    .reduce((acc, result) => {
      const key = families.unit_families[result.scenario_id]
      return acc.set(key, foldUnit(acc.get(key), unitObservation(run, result)))
    }, new Map())
  return [...folded.entries()].map(([family_key, observed]) => ({
    family_key,
    title: families.family_titles[family_key] ?? null,
    ...observed,
    run_id: run.run_id,
    started_at: run.run?.started_at ?? null,
    plan_sha256: run.plan_sha256 ?? null,
    fixtures: fixturesOf(run, families, family_key),
  }))
}

const startedAtOf = (run) => run?.run?.started_at ?? ''
const newestActive = (active) => active.reduce((best, run) => (
  best == null || startedAtOf(run) > startedAtOf(best) ? run : best
), null)

// Latest across runs = max instant; an equal instant goes to the newest run by started_at.
const supersedes = (candidate, incumbent) => incumbent == null
  || isNewer(candidate.completed_at, incumbent.completed_at)
  || (candidate.completed_at === incumbent.completed_at && (candidate.started_at ?? '') > (incumbent.started_at ?? ''))

const scenarioRow = (family_key, observations, newestPlanSha) => {
  const latest = observations.reduce((best, observed) => (supersedes(observed, best) ? observed : best), null)
  return {
    family_key,
    title: observations.map((o) => o.title).find((title) => title != null) ?? null,
    latest_status: latest.status,
    provenance: { run_id: latest.run_id, segment: latest.segment, completed_at: latest.completed_at },
    fixtures: latest.fixtures,
    runs_seen: observations.length,
    plan_differs: latest.plan_sha256 != null && newestPlanSha != null && latest.plan_sha256 !== newestPlanSha,
  }
}

function scenarioRows(active) {
  const newestPlanSha = newestActive(active)?.plan_sha256 ?? null
  const byFamily = active.flatMap(familyObservations).reduce((acc, observed) => (
    acc.set(observed.family_key, [...(acc.get(observed.family_key) ?? []), observed])
  ), new Map())
  return [...byFamily.entries()]
    .map(([family_key, observations]) => scenarioRow(family_key, observations, newestPlanSha))
    .sort((left, right) => familyKeyCompare(left.family_key, right.family_key))
}

const runRow = (run) => ({
  run_id: run.run_id,
  started_at: run.run?.started_at ?? null,
  finalized_at: run.run?.finalized_at ?? null,
  task_status: run.task?.status ?? null,
  plan_sha256: run.plan_sha256 ?? null,
  segments: (run.scope?.segments ?? []).length,
  counts: countScenarioStatuses(run.results ?? []),
  invalidation: {
    state: run.classification?.state ?? 'active',
    source: run.classification?.source ?? null,
    detail: run.classification?.detail ?? null,
  },
})

const invalidatedRow = (run) => ({
  run_id: run.run_id,
  state: run.classification?.state ?? null,
  source: run.classification?.source ?? null,
  detail: run.classification?.detail ?? null,
  invalidated_at: run.classification?.invalidated_at ?? null,
})

const legacyRow = (row) => ({
  run_id: row.dir_name, state: row.state ?? null, source: row.source ?? null,
  detail: row.detail ?? null, invalidated_at: row.invalidated_at ?? null,
})

export function buildCampaignReport({ featureKey, runs = [], legacyRows = [], skippedRuns = [], generatedAt }) {
  const active = runs.filter(isActive)
  return {
    schema_version: 1,
    feature_key: featureKey,
    generated_at: generatedAt,
    runs: runs.map(runRow),
    scenarios: scenarioRows(active),
    invalidated_runs: [...runs.filter((run) => !isActive(run)).map(invalidatedRow), ...legacyRows.map(legacyRow)],
    skipped_runs: skippedRuns.map(({ run_id, reason }) => ({ run_id, reason })),
  }
}

// ---- markdown --------------------------------------------------------------------------

const DASH = '—'
const cell = (value) => (value == null || value === '' ? DASH : String(value).replace(/\|/g, '\\|'))
const tableRow = (cells) => `| ${cells.map(cell).join(' | ')} |`
const table = (headers, rows) => [tableRow(headers), `|${headers.map(() => '---').join('|')}|`, ...rows.map(tableRow)].join('\n')

const RUN_HEADERS = ['Run', 'Started', 'Finalized', 'Status', 'Plan', 'Segments', 'Counts', 'Invalidation']
const SCENARIO_HEADERS = ['Scenario', 'Title', 'Latest', 'Provenance', 'Fixtures', 'Runs seen', 'Plan']

const countsCell = (counts) => Object.entries(counts ?? {})
  .filter(([, count]) => count > 0)
  .map(([status, count]) => `${status} ${count}`)
  .join(' · ')

const runCells = (row) => [
  row.run_id, row.started_at, row.finalized_at, row.task_status,
  row.plan_sha256 ? row.plan_sha256.slice(0, 12) : null,
  row.segments, countsCell(row.counts),
  row.invalidation.state === 'active' ? 'active' : `${row.invalidation.state} (${row.invalidation.source ?? 'unknown'})`,
]

const scenarioCells = (row) => [
  row.family_key, row.title, row.latest_status,
  `${row.provenance.run_id} · segment ${row.provenance.segment}`,
  row.fixtures.join(', '), row.runs_seen, row.plan_differs ? 'differs' : 'same',
]

const invalidatedLine = (row) => `- ${row.run_id} — ${row.state} (${row.source ?? 'unknown'})`
const skippedLine = (row) => `- ${row.run_id} — ${row.reason}`

export function renderCampaignReportMd(model) {
  const sections = [
    `# Campaign report — ${model.feature_key}`,
    `Generated: ${model.generated_at}`,
    '## Runs',
    table(RUN_HEADERS, model.runs.map(runCells)),
    '## Scenarios (latest status)',
    table(SCENARIO_HEADERS, model.scenarios.map(scenarioCells)),
    '## Invalidated runs',
    model.invalidated_runs.length === 0 ? '(none)' : model.invalidated_runs.map(invalidatedLine).join('\n'),
    ...(model.skipped_runs.length > 0 ? ['## Skipped runs', model.skipped_runs.map(skippedLine).join('\n')] : []),
  ]
  return `${sections.join('\n\n')}\n`
}
