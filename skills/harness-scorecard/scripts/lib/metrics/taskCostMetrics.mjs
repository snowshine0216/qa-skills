// Per-skill cost, cost-per-success, tokens and time metrics of adopted skills (SPEC D6, criterion 5),
// read from `task-metric` rows only: no session log, no run-cost row. Pure: (rows, ctx) → Result.
// Cost = the sum of the paying attempts' llm_cost_usd (taskCost.mjs: the hand function's cost is the sum
// of the attempts whose kind starts with `hand`); time = elapsed seconds (areview: the review_run record).
// Successes are the success metric's own hits (never re-derived), so the pipeline, platform-version and
// date filters narrow cost and success alike. A record with no known cost lowers coverage, never adds 0.
import { catalogEntry } from './catalog.mjs'
import { costMetricId } from './costSkills.mjs'
import { dedupeCaseUnits } from './caseDedupe.mjs'
import { buildResult } from './result.mjs'
import { gate, shownState, withBase } from './taskResult.mjs'
import { taskShares, taskTotals, taskUnits } from './taskCost.mjs'

const allRows = () => true
const ofOrigin = (skill) => (u) => !skill.origin || u.row?.facts?.origin === skill.origin

const successHits = (base, skill, rows, ctx) => {
  if (skill.success === null) return null
  const keep = ctx.unitFilter ?? allRows
  const units = base[skill.success](rows, { sources: ctx.sources, asOf: ctx.asOf, includeUnits: true }).units ?? []
  return dedupeCaseUnits(units.filter(ofOrigin(skill)).filter((u) => keep(u.row))).filter((u) => u.hit === true).length
}

// measure → what it adds up and divides by. `field` is the amount's name on the result, as the session-based ones.
const MEASURES = {
  'cost.per-success': { amount: (t) => t.costUsd, field: 'spendUsd', divisor: 'successes' },
  'cost.per-run': { amount: (t) => t.costUsd, field: 'spendUsd', divisor: 'runs' },
  'time.active-per-success': { amount: (t) => t.elapsedSeconds * 1000, field: 'activeMs', divisor: 'successes', coverage: false },
  'time.active-per-run': { amount: (t) => t.elapsedSeconds * 1000, field: 'activeMs', divisor: 'runs', coverage: false },
}

const rowsOf = (shares) => shares.map((s) => s.row)

const coverageMetric = (skill, source) => (rows, ctx) => {
  const entry = catalogEntry(costMetricId('cost.coverage', skill.key))
  const units = taskUnits(taskShares(source, rows, ctx.unitFilter))
  const blocked = gate(entry, units, ctx)
  if (blocked) return blocked
  // No success metric yet (areviewfile): coverage says why not, never 0 (as cost.mjs).
  if (skill.success === null) return withBase(entry, { state: 'unavailable', reason: 'NO_SUCCESS_METRIC', unitCount: units.length })
  return buildResult(entry, units, ctx)
}

const tokensMetric = (skill, source) => (rows, ctx) => {
  const entry = catalogEntry(costMetricId('tokens.per-success', skill.key))
  const shares = taskShares(source, rows, ctx.unitFilter)
  const blocked = gate(entry, taskUnits(shares), ctx)
  if (blocked) return blocked
  const reason = skill.success === null ? 'NO_SUCCESS_METRIC' : 'TOKENS_NOT_REPORTED'
  return withBase(entry, { state: 'unavailable', reason, unitCount: shares.length })
}

const ratioMetric = (base, skill, source, metric) => (rows, ctx) => {
  const entry = catalogEntry(costMetricId(metric, skill.key))
  const measure = MEASURES[metric]
  const shares = taskShares(source, rows, ctx.unitFilter)
  const units = taskUnits(shares)
  const blocked = gate(entry, units, ctx)
  if (blocked) return blocked
  const totals = taskTotals(shares)
  const successes = measure.divisor === 'successes' ? successHits(base, skill, rows, ctx) : null
  const fields = { unitCount: shares.length, [measure.field]: measure.amount(totals), successes, runs: totals.runs, sessions: null, settled: totals.costCoverage.n, coverage: totals.costCoverage.n ? totals.costCoverage.k / totals.costCoverage.n : null }
  if (measure.divisor === 'successes' && skill.success === null) return withBase(entry, { ...fields, state: 'unavailable', reason: 'NO_SUCCESS_METRIC' })
  const divisor = measure.divisor === 'runs' ? totals.runs : successes
  if (!divisor) return withBase(entry, { ...fields, state: 'unavailable', reason: 'NO_COVERED_SUCCESS' })
  const cover = measure.coverage === false ? null : { ...totals.costCoverage, code: 'COST_COVERAGE' }
  const { state, reasons } = shownState(entry, ctx, cover)
  return withBase(entry, { ...fields, state, reasons, value: measure.amount(totals) / divisor, ...(ctx.includeUnits ? { units, rows: rowsOf(shares) } : {}) })
}

/** The six cost and time metrics of an adopted skill key, keyed by catalog id. */
export const taskSkillMetrics = (base, skill, source) => ({
  [costMetricId('cost.coverage', skill.key)]: coverageMetric(skill, source),
  [costMetricId('tokens.per-success', skill.key)]: tokensMetric(skill, source),
  ...Object.fromEntries(Object.keys(MEASURES).map((metric) => [costMetricId(metric, skill.key), ratioMetric(base, skill, source, metric)])),
})
