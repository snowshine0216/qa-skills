// Per-skill cost, cost-per-success, tokens and time metrics of adopted skills (SPEC D6, criterion 5),
// read from `task-metric` rows only: no session log, no run-cost row. Pure: (rows, ctx) → Result.
// Cost = the sum of the paying attempts' llm_cost_usd (taskCost.mjs: the hand function's cost is the sum
// of the attempts whose kind starts with `hand`). AI time and tokens = the sum of a whole share's step
// ai_seconds / tokens (T43B, taskCost.mjs); the elapsed seconds (areview: the review_run record) stay on a time
// result as its wall time, `wallMs`. Successes are the success metric's own hits (never re-derived), so the
// pipeline, platform-version and date filters narrow cost and success alike. Each measure has its own coverage:
// a record with no known cost, AI time or tokens lowers it (COST_ / TIME_ / TOKEN_COVERAGE), never adds 0, and a
// time or token measure no record knows is unavailable (TIME_ / TOKENS_NOT_REPORTED).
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

// measure → what it adds up, the coverage it reads and divides by. `field` is the amount's name on the result.
const COST = { amount: (t) => t.costUsd, field: 'spendUsd', coverage: 'costCoverage', code: 'COST_COVERAGE' }
const TIME = { amount: (t) => t.aiSeconds * 1000, field: 'activeMs', coverage: 'timeCoverage', code: 'TIME_COVERAGE', none: 'TIME_NOT_REPORTED', wall: true }
const MEASURES = {
  'tokens.per-success': { amount: (t) => t.tokens, field: 'tokens', coverage: 'tokenCoverage', code: 'TOKEN_COVERAGE', none: 'TOKENS_NOT_REPORTED', divisor: 'successes' },
  'cost.per-success': { ...COST, divisor: 'successes' },
  'cost.per-run': { ...COST, divisor: 'runs' },
  'time.active-per-success': { ...TIME, divisor: 'successes' },
  'time.active-per-run': { ...TIME, divisor: 'runs' },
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

// The fields every ratio result carries, shown or not: the amount, its divisors and its own coverage.
const fieldsOf = (measure, shares, totals, successes) => {
  const cover = totals[measure.coverage]
  return {
    unitCount: shares.length, [measure.field]: measure.amount(totals), successes, runs: totals.runs, sessions: null, settled: cover.n,
    coverage: cover.n ? cover.k / cover.n : null, ...(measure.wall ? { wallMs: totals.elapsedSeconds * 1000 } : {}),
  }
}

// Why the ratio cannot be shown, or null: no success metric, nothing known, nothing to divide by.
const blockedReason = (measure, skill, cover, divisor) => {
  if (measure.divisor === 'successes' && skill.success === null) return 'NO_SUCCESS_METRIC'
  if (measure.none && cover.k === 0) return measure.none
  return divisor ? null : 'NO_COVERED_SUCCESS'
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
  const fields = fieldsOf(measure, shares, totals, successes)
  const cover = totals[measure.coverage]
  const divisor = measure.divisor === 'runs' ? totals.runs : successes
  const reason = blockedReason(measure, skill, cover, divisor)
  if (reason) return withBase(entry, { ...fields, state: 'unavailable', reason })
  const { state, reasons } = shownState(entry, ctx, { ...cover, code: measure.code })
  return withBase(entry, { ...fields, state, reasons, value: measure.amount(totals) / divisor, ...(ctx.includeUnits ? { units, rows: rowsOf(shares) } : {}) })
}

/** The six cost and time metrics of an adopted skill key, keyed by catalog id. */
export const taskSkillMetrics = (base, skill, source) => ({
  [costMetricId('cost.coverage', skill.key)]: coverageMetric(skill, source),
  ...Object.fromEntries(Object.keys(MEASURES).map((metric) => [costMetricId(metric, skill.key), ratioMetric(base, skill, source, metric)])),
})
