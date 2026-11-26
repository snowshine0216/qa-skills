// The Formal verification tab's data (SPEC-scorecard-formal-tab §3). Pure: ledger rows + the page filter →
// { plans, runs, planRuns, sideBySide, surfaces }; each plan carries its heatmap, rule board, stories and walks
// (formalModel.mjs, SPEC formal-integration S3). Every number comes from the formal rows and the plan
// runs' run-cost rows; nothing is computed in the browser. Unknown stays null ("not recorded").
// Surfaces are the base's current state, so the span does not narrow them.
import { rowPredicate } from '../metrics/filters.mjs'
import { ableToFailOf, baseRulesBySurface, passesReplayGate } from '../metrics/formal.mjs'
import { sumOrNull } from './costStepsSession.mjs'
import { planCostOf, planRunCosts } from './formalCosts.mjs'
import { planModelOf } from './formalModel.mjs'

const PLACES = ['question', 'alignment', 'case', 'backlog', 'none']
const formalOf = (rows, kind) => rows.filter((r) => r.lane === 'formal' && r.facts?.kind === kind)
const byFolder = (rows, folder) => rows.filter((r) => r.facts.folder === folder)
const newest = (rows, field) => [...rows].sort((a, b) => String(b.facts[field] ?? '').localeCompare(String(a.facts[field] ?? '')))[0] ?? null

const funnelOf = (check, coverage, results) => ({
  states: check?.facts.distinctStates ?? null, statesGenerated: check?.facts.statesGenerated ?? null,
  arrows: coverage?.facts.arrows ?? null, covered: coverage?.facts.covered ?? null,
  notTested: coverage?.facts.notTested ?? null, unmapped: coverage?.facts.unmapped ?? null,
  results: results.length,
  went: Object.fromEntries(PLACES.map((p) => [p, results.filter((r) => (r.facts.placements ?? []).includes(p)).length])),
})

const planCard = (rows, bases, allRows) => (planRow) => {
  const { folder } = planRow.facts
  const runs = byFolder(formalOf(rows, 'tlc-run'), folder)
  const coverage = newest(byFolder(formalOf(rows, 'coverage'), folder), 'at')
  const check = newest(runs.filter((r) => r.facts.purpose === 'check'), 'startedAt')
  const ableToFail = ableToFailOf({ folder, tlcRows: runs, indexedRuns: planRow.facts.indexedRuns ?? [], bases })
  return {
    folder, key: planRow.facts.key,
    funnel: funnelOf(check, coverage, byFolder(formalOf(rows, 'result'), folder)),
    tlc: { runs: runs.length, machineMs: runs.length ? sumOrNull(runs.map((r) => r.facts.wallMs)) : null, coverageMs: coverage?.facts.wallMs ?? null, ableToFail },
    model: planModelOf({ rows, allRows, folder, check, bases }),
  }
}

const pbtRun = (r) => ({
  ...r.facts, surfaceRun: r.facts.featureKey === null,
  replay: r.facts.replay ? { ...r.facts.replay, passed: passesReplayGate(r.facts.replay) } : null,
})

const surfaceCard = (rows) => (r) => ({
  ...r.facts,
  openItems: formalOf(rows, 'backlog-item').filter((i) => i.facts.surface === r.facts.id && i.facts.status === 'open')
    .map((i) => ({ id: i.facts.id, itemKind: i.facts.itemKind, opened: i.facts.opened, item: i.facts.item })),
})

const sidePlan = (costOf) => (p) => ({
  folder: p.facts.folder, hasModel: p.facts.hasModel, cases: p.facts.cases ?? null, questions: p.facts.questions ?? null,
  alignmentRows: p.facts.alignmentRows ?? null, ...costOf(p.facts.folder), ownerMinutes: p.facts.ownerMinutes ?? null, gateWallMs: p.facts.gateWallMs ?? null,
})

// Same feature key, at least one plan with a model and one without.
const sideBySide = (plans, costOf) => [...new Set(plans.map((p) => p.facts.key).filter(Boolean))].sort().flatMap((key) => {
  const mine = plans.filter((p) => p.facts.key === key).sort((a, b) => a.facts.folder.localeCompare(b.facts.folder))
  const both = mine.some((p) => p.facts.hasModel) && mine.some((p) => !p.facts.hasModel)
  return both ? [{ key, plans: mine.map(sidePlan(costOf)) }] : []
})

export const formalTab = (rows, { filter = {} } = {}) => {
  const keep = rowPredicate(filter)
  const inSpan = rows.filter(keep)
  const plans = formalOf(inSpan, 'plan').sort((a, b) => a.facts.folder.localeCompare(b.facts.folder))
  const minutes = new Map(plans.map((p) => [p.facts.folder, p.facts.ownerMinutes ?? null]))
  const planRuns = planRunCosts(inSpan.filter((r) => r.lane === 'run-cost' && r.facts?.skill === 'qa-test-plan'), (f) => minutes.get(f) ?? null)
  const sessions = inSpan.filter((r) => r.lane === 'session-usage')
  return {
    plans: plans.filter((p) => p.facts.hasModel).map(planCard(inSpan, baseRulesBySurface(formalOf(rows, 'surface')), rows)),
    runs: formalOf(inSpan, 'pbt-run').sort((a, b) => String(a.facts.startedAt ?? '').localeCompare(String(b.facts.startedAt ?? ''))).map(pbtRun),
    planRuns,
    sideBySide: sideBySide(plans, planCostOf(planRuns, sessions)),
    surfaces: formalOf(rows, 'surface').sort((a, b) => a.facts.id.localeCompare(b.facts.id)).map(surfaceCard(rows)),
  }
}
