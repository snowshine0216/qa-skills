// Stage 2 cost metrics per skill (SPEC-stage-2-receipts §5.1, METRICS-CATALOG §3 "Cost"). Pure.
// An adopted skill (readers/usage/adopted.mjs) reads task-metric rows instead (taskCostMetrics.mjs).
// Success is never re-derived: each metric reads the success metric's own units (hit / miss / pending).
// `costMetrics(base)` takes the Stage 1 metric functions explicitly, so there is no import cycle.
import { catalogEntry } from './catalog.mjs'
import { COST_SKILLS, RECEIPTS_SINCE, costMetricId } from './costSkills.mjs'
import { costPopulation, sessionTokens } from './costPopulation.mjs'
import { buildResult, partialReasons, requiredError } from './result.mjs'
import { skillSessionRows } from './skillSessions.mjs'
import { TASK_SOURCES } from './taskCost.mjs'
import { taskSkillMetrics } from './taskCostMetrics.mjs'

const allRows = () => true

// A key with an origin (fixareview, fixdirect) keeps only its origin's rows of the shared success metric.
const ofOrigin = (skill) => (u) => !skill.origin || u.row?.facts?.origin === skill.origin

// A skill with no success metric yet (success null) has no success units: its sessions count per run.
const successUnits = (base, skill, rows, ctx) => (skill.success === null ? []
  : (base[skill.success](rows, { sources: ctx.sources, asOf: ctx.asOf, includeUnits: true }).units ?? []).filter(ofOrigin(skill)))

const NO_SUCCESS = Object.freeze({ state: 'unavailable', reason: 'NO_SUCCESS_METRIC', reasons: [] })

// A session split into runs counts only this skill's runs and the parts wholly its own (skillSessions.mjs).
const populationOf = (base, skill, rows, ctx) =>
  costPopulation(successUnits(base, skill, rows, ctx), skillSessionRows(rows, skill.runSkill), ctx.unitFilter ?? allRows, skill.runSkill)

const notesOf = (skill, pop) => ({
  successMetric: skill.success, receiptsSince: RECEIPTS_SINCE, beforeReceipts: pop.beforeReceipts, pendingRuns: pop.pendingRuns,
  sharedCrossSkill: pop.sharedCrossSkill,
})

const coverageMetric = (base, skill) => (rows, ctx) => {
  const pop = populationOf(base, skill, rows, ctx)
  const result = buildResult(catalogEntry(costMetricId('cost.coverage', skill.key)), pop.coverageUnits, ctx)
  const noSuccess = skill.success === null && result.state !== 'error'
  return { ...result, ...(noSuccess ? { ...NO_SUCCESS, value: null } : {}), notes: notesOf(skill, pop) }
}

// Ratio measures: which totals they read, the amount field and the divisor. `runs` = distinct
// stamped runs (skill, run folder) of the counted sessions, not run rows.
const MEASURES = {
  'cost.per-success': { totals: 'usd', field: 'spendUsd', divisor: 'successes' },
  'cost.per-run': { totals: 'usd', field: 'spendUsd', divisor: 'runs' },
  'tokens.per-success': { totals: 'tokens', field: 'tokens', divisor: 'successes' },
  'time.active-per-success': { totals: 'active', field: 'activeMs', divisor: 'successes', notReported: 'TIME_NOT_REPORTED', coverage: 'activeCoverage', coverageCode: 'TIME_COVERAGE' },
  'time.active-per-run': { totals: 'active', field: 'activeMs', divisor: 'runs', notReported: 'TIME_NOT_REPORTED', coverage: 'activeCoverage', coverageCode: 'TIME_COVERAGE' },
}

const sessionUnit = (s) => ({
  rowId: s.row.id, status: s.row.facts.status, costUsd: s.row.facts.costUsd ?? null, tokens: sessionTokens(s.row.facts),
  attribution: s.row.facts.attribution.class, runRowIds: s.units.map((u) => u.rowId), source: s.row.source,
})

// Cost and tokens use the USD coverage (Stage 2, unchanged); active time uses its own.
const coverageOf = (measure, pop) => pop[measure.coverage ?? 'coverage']

const ratioState = (entry, measure, totals, pop, ctx, skill) => {
  const error = requiredError(entry, pop.since, ctx.sources)
  if (error) return { state: 'error', reason: error, reasons: [] }
  if (skill.success === null && measure.divisor === 'successes') return NO_SUCCESS
  // Time only: eligible sessions exist but none reports it (Codex, an old cache) → say so, never 0.
  if (totals.sessions.length === 0 && measure.notReported && totals.notReported > 0) return { state: 'unavailable', reason: measure.notReported, reasons: [] }
  if (totals.sessions.length === 0) return { state: 'unavailable', reason: 'NO_ELIGIBLE_SESSIONS', reasons: [] }
  if (totals[measure.divisor] === 0) return { state: 'unavailable', reason: 'NO_COVERED_SUCCESS', reasons: [] }
  const { k, n } = coverageOf(measure, pop)
  const reasons = [...partialReasons(entry, ctx.sources, ctx.quarantinedInScope ?? 0), ...(k < n ? [`${measure.coverageCode ?? 'COST_COVERAGE'}:${k}/${n}`] : [])]
  return { state: reasons.length ? 'partial' : 'ok', reason: null, reasons, value: totals.amount / totals[measure.divisor] }
}

const ratioMetric = (base, skill, metric) => (rows, ctx) => {
  const entry = catalogEntry(costMetricId(metric, skill.key))
  const measure = MEASURES[metric]
  const pop = populationOf(base, skill, rows, ctx)
  const totals = pop[measure.totals]
  const { value = null, ...state } = ratioState(entry, measure, totals, pop, ctx, skill)
  const shown = state.state !== 'error'
  return {
    metricId: entry.id, kind: entry.kind, ...state, value, k: null, n: null, pending: null, ci: null, count: null, lastGood: null,
    corrected: totals.units.filter((u) => u.corrected).length, unitCount: totals.units.length,
    [measure.field]: shown ? totals.amount : null, successes: shown ? totals.successes : null, runs: shown ? totals.runs : null,
    sessions: shown ? totals.sessions.length : null, settled: coverageOf(measure, pop).n,
    coverage: coverageOf(measure, pop).n ? coverageOf(measure, pop).k / coverageOf(measure, pop).n : null,
    notes: { ...notesOf(skill, pop), pricedSessions: totals.priced, sessionsLeftOut: { ...pop.sessionsLeftOut, incomplete: totals.incomplete, notReported: totals.notReported } },
    ...(ctx.includeUnits ? { units: totals.units, sessionUnits: totals.sessions.map(sessionUnit) } : {}),
  }
}

const skillMetrics = (base, skill) => (TASK_SOURCES[skill.key] ? Object.entries(taskSkillMetrics(base, skill, TASK_SOURCES[skill.key])) : [
  [costMetricId('cost.coverage', skill.key), coverageMetric(base, skill)],
  ...Object.keys(MEASURES).map((metric) => [costMetricId(metric, skill.key), ratioMetric(base, skill, metric)]),
])

export const costMetrics = (base) => Object.freeze(Object.fromEntries(COST_SKILLS.flatMap((skill) => skillMetrics(base, skill))))
