// Formal tab: each qa-test-plan run's cost by step (SPEC-scorecard-formal-tab §3 "Where the extra goes").
// Pure. One entry per plan folder, summing its run-cost rows (one per session) step by step in first-seen
// trace order; the model steps (model-author, model-run, coverage) are flagged and totalled. Unknown stays
// null: one null value nulls its sum, never 0.
import { MODEL_STEPS } from '../metrics/formalShare.mjs'
import { sumOrNull, tokenTotal } from './costStepsSession.mjs'

const GATE = 'owner-review'
const UNKNOWN = Object.freeze({ usd: null, aiMs: null, tokens: null })
const folderOf = (runDir) => String(runDir ?? '').split('/')[1] ?? null
const groupBy = (list, keyFn) => list.reduce((map, item) => new Map(map).set(keyFn(item), [...(map.get(keyFn(item)) ?? []), item]), new Map())

const stepOf = (s) => ({ name: s.name, usd: s.usd ?? null, aiMs: s.aiMs ?? null, wallMs: s.wallMs ?? null, gateWaitMs: s.gateWaitMs ?? null, tokens: tokenTotal(s.tokens) })

const merge = (steps) => ({
  name: steps[0].name, model: MODEL_STEPS.includes(steps[0].name),
  usd: sumOrNull(steps.map((s) => s.usd)), aiMs: sumOrNull(steps.map((s) => s.aiMs)), wallMs: sumOrNull(steps.map((s) => s.wallMs)),
  gateWaitMs: sumOrNull(steps.map((s) => s.gateWaitMs)), tokens: sumOrNull(steps.map((s) => s.tokens)),
})

const measures = (list) => ({ usd: sumOrNull(list.map((x) => x.usd)), aiMs: sumOrNull(list.map((x) => x.aiMs)), tokens: sumOrNull(list.map((x) => x.tokens)) })
const totalsOf = (rows) => measures(rows.map((r) => ({ usd: r.facts.totals?.usd ?? null, aiMs: r.facts.totals?.aiMs ?? null, tokens: tokenTotal(r.facts.totals?.tokens) })))
const stepsFromOf = (rows) => {
  const kinds = [...new Set(rows.map((r) => r.facts.stepsFrom ?? 'none'))]
  return kinds.length === 1 ? kinds[0] : 'mixed'
}

const planRun = (folder, rows, ownerMinutes) => {
  const steps = [...groupBy(rows.flatMap((r) => (r.facts.steps ?? []).map(stepOf)), (s) => s.name).values()].map(merge)
  const gate = steps.filter((s) => s.name === GATE)
  return {
    folder, runDir: `qa-test-plan/${folder}`, sessions: rows.length, stepsFrom: stepsFromOf(rows),
    steps, totals: totalsOf(rows), model: stepsFromOf(rows) === 'trace' ? measures(steps.filter((s) => s.model)) : UNKNOWN,
    gateWaitMs: gate.length ? sumOrNull(gate.map((s) => s.gateWaitMs)) : null, ownerMinutes: ownerMinutes ?? null,
  }
}

// runCostRows: run-cost rows of qa-test-plan (already in the page filter); minutesOf: folder → minutes.
export const planRunCosts = (runCostRows, minutesOf = () => null) =>
  [...groupBy(runCostRows, (r) => folderOf(r.facts.runDir)).entries()].filter(([folder]) => folder)
    .sort(([a], [b]) => a.localeCompare(b)).map(([folder, rows]) => planRun(folder, rows, minutesOf(folder)))

// A plan with no run-cost row is paid by a session whose only stamped run is that plan (whole session).
const singleRunSession = (sessions, runDir) => sessions.find((s) => (s.facts.runs ?? []).length === 1 && s.facts.runs[0].runDir === runDir) ?? null

// folder → { usd, aiMs, costFrom } from its plan run's totals, else a single-run session, else unknown.
export const planCostOf = (planRuns, sessions) => (folder) => {
  const run = planRuns.find((r) => r.folder === folder)
  if (run && run.totals.usd !== null) return { usd: run.totals.usd, aiMs: run.totals.aiMs, costFrom: 'run-cost' }
  const s = singleRunSession(sessions, `qa-test-plan/${folder}`)
  if (s) return { usd: Number.isFinite(s.facts.costUsd) ? s.facts.costUsd : null, aiMs: Number.isFinite(s.facts.activeMs) ? s.facts.activeMs : null, costFrom: 'session' }
  return { usd: null, aiMs: null, costFrom: null }
}
