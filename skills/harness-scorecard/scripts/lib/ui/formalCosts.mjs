// Formal tab: each qa-test-plan run's cost by step (SPEC-scorecard-formal-tab §3 "Where the extra goes",
// SPEC-records-only T38). Pure. One entry per plan folder, summing its plan_round records (one per round) step by
// step in first-seen order; the model steps (model-author, model-run, coverage) are flagged and totalled. A
// backfilled record's '(not recorded)' step and the owner-review gate step are shown as the record says; the gate
// wait is the gate step's wall time. Unknown stays null: one null value nulls its sum, never 0.
import { MODEL_STEPS } from '../metrics/formalShare.mjs'
import { isTraced, stepView } from '../metrics/recordSteps.mjs'
import { sumOrNull } from './costStepsSession.mjs'

const GATE = 'owner-review'
const UNKNOWN = Object.freeze({ usd: null, aiMs: null, tokens: null })
const groupBy = (list, keyFn) => list.reduce((map, item) => new Map(map).set(keyFn(item), [...(map.get(keyFn(item)) ?? []), item]), new Map())

/** A qa-test-plan task-metric row is a plan round. */
export const isPlanRound = (r) => r.lane === 'task-metric' && r.facts?.skill === 'qa-test-plan' && r.facts.taskType === 'plan_round'
const folderOf = (row) => row.facts.context?.folder ?? row.facts.runId ?? null
const stepsOf = (row) => (row.facts.steps ?? []).map((s) => stepView(s, row.facts.costSource))

const merge = (steps) => ({
  name: steps[0].name, model: MODEL_STEPS.includes(steps[0].name),
  usd: sumOrNull(steps.map((s) => s.usd)), aiMs: sumOrNull(steps.map((s) => s.aiMs)), wallMs: sumOrNull(steps.map((s) => s.wallMs)),
  gateWaitMs: sumOrNull(steps.map((s) => s.gateWaitMs)), tokens: sumOrNull(steps.map((s) => s.tokens)),
})

const measures = (list) => ({ usd: sumOrNull(list.map((x) => x.usd)), aiMs: sumOrNull(list.map((x) => x.aiMs)), tokens: sumOrNull(list.map((x) => x.tokens)) })
// A record's totals: its own USD; AI time and tokens from its steps (null when it has none).
const recordTotals = (row) => {
  const steps = stepsOf(row)
  const sum = (field) => (steps.length ? sumOrNull(steps.map((s) => s[field])) : null)
  return { usd: Number.isFinite(row.facts.costUsd) ? row.facts.costUsd : null, aiMs: sum('aiMs'), tokens: sum('tokens') }
}
const stepsFromOf = (rows) => {
  const kinds = [...new Set(rows.map((r) => (isTraced(r.facts.steps) ? 'trace' : 'none')))]
  return kinds.length === 1 ? kinds[0] : 'mixed'
}

const planRun = (folder, rows, ownerMinutes) => {
  const steps = [...groupBy(rows.flatMap(stepsOf), (s) => s.name).values()].map(merge)
  const gate = steps.filter((s) => s.name === GATE)
  const stepsFrom = stepsFromOf(rows)
  return {
    folder, runDir: `qa-test-plan/${folder}`, records: rows.length, stepsFrom,
    steps, totals: measures(rows.map(recordTotals)), model: stepsFrom === 'trace' ? measures(steps.filter((s) => s.model)) : UNKNOWN,
    gateWaitMs: gate.length ? sumOrNull(gate.map((s) => s.gateWaitMs)) : null, ownerMinutes: ownerMinutes ?? null,
  }
}

// planRounds: plan_round task-metric rows (already in the page filter); minutesOf: folder → minutes.
export const planRunCosts = (planRounds, minutesOf = () => null) =>
  [...groupBy(planRounds, folderOf).entries()].filter(([folder]) => folder)
    .sort(([a], [b]) => a.localeCompare(b)).map(([folder, rows]) => planRun(folder, rows, minutesOf(folder)))

// folder → { usd, aiMs, costFrom } from its plan run's records, else unknown.
export const planCostOf = (planRuns) => (folder) => {
  const run = planRuns.find((r) => r.folder === folder)
  return run ? { usd: run.totals.usd, aiMs: run.totals.aiMs, costFrom: 'record' } : { usd: null, aiMs: null, costFrom: null }
}
