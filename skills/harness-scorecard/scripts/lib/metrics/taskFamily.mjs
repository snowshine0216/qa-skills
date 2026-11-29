// areview.attempts-mean, areview.retry-cost-share and areview.human-minutes (SPEC D6). Pure.
// They read the automation-review failure_triage records of `task-metric` rows only (the `taskmetrics`
// source): the attempts of a judged case, what the extra attempts cost, and the minutes people reported.
// areview.cost-usd is cost.total:automation-review (totals.mjs, taskTotals.mjs): one sum, no second metric.
//   areview.attempts-mean     mean attempts per triaged case (a rule decision is attempt 1)
//   areview.retry-cost-share  cost of the attempts with n > 1 ÷ the cost of every attempt, records with a
//                             known cost only; unavailable when no triage cost is known
// A case is one job × TC of a run and its same-day `-N` re-runs (reruns.mjs, issue #1307): the re-run attempts are
// retries numbered after the base run's, so a re-run adds attempts to a case, not a case.
//   areview.human-minutes     Σ facts.humanMinutes over the review records (failure_triage and review_run)
import { catalogEntry } from './catalog.mjs'
import { gate, shownState, withBase } from './taskResult.mjs'
import { taskUnits } from './taskCost.mjs'
import { triageCases } from './reruns.mjs'

const SKILL = 'automation-review'
const TRIAGE = 'failure_triage'

const sum = (values) => values.reduce((total, v) => total + v, 0)

const recordsOf = (rows, ctx, types) => rows
  .filter((r) => r.lane === 'task-metric' && r.facts?.skill === SKILL && types.includes(r.facts.taskType))
  .filter((r) => !ctx.unitFilter || ctx.unitFilter(r))

const unitsOf = (records) => records.map((row) => ({ rowId: row.id, hit: true, corrected: false, source: row.source, row }))

const costKnown = (row) => row.facts.attempts.every((a) => Number.isFinite(a.llm_cost_usd))

const attemptsMean = (rows, ctx) => {
  const entry = catalogEntry('areview.attempts-mean')
  const records = recordsOf(rows, ctx, [TRIAGE])
  const units = unitsOf(records)
  const cases = triageCases(records)
  return gate(entry, units, ctx) ?? withBase(entry, {
    ...shownState(entry, ctx), value: sum(records.map((r) => r.facts.attempt)) / cases.length, runs: cases.length, settled: records.length,
    unitCount: records.length, ...(ctx.includeUnits ? { units } : {}),
  })
}

const retryCostShare = (rows, ctx) => {
  const entry = catalogEntry('areview.retry-cost-share')
  const records = recordsOf(rows, ctx, [TRIAGE])
  const units = unitsOf(records)
  const blocked = gate(entry, units, ctx)
  if (blocked) return blocked
  const known = records.filter(costKnown)
  const knownIds = new Set(known.map((r) => r.id))
  const attempts = triageCases(records).flatMap((c) => c.attempts).filter((a) => knownIds.has(a.rowId))
  const total = sum(attempts.map((a) => a.llm_cost_usd))
  const fields = { runs: known.length, settled: records.length, unitCount: records.length, coverage: { k: known.length, n: records.length } }
  if (known.length === 0 || total === 0) return withBase(entry, { ...fields, state: 'unavailable', reason: 'COST_NOT_REPORTED' })
  const retry = sum(attempts.filter((a) => a.n > 1).map((a) => a.llm_cost_usd))
  return withBase(entry, {
    ...fields, ...shownState(entry, ctx, { k: known.length, n: records.length, code: 'COST_COVERAGE' }), value: retry / total,
    retryUsd: retry, totalUsd: total, ...(ctx.includeUnits ? { units } : {}),
  })
}

const humanMinutes = (rows, ctx) => {
  const entry = catalogEntry('areview.human-minutes')
  const records = recordsOf(rows, ctx, [TRIAGE, 'review_run'])
  const units = taskUnits(records.map((row) => ({ row, costUsd: 0 })))
  return gate(entry, units, ctx) ?? withBase(entry, {
    ...shownState(entry, ctx), value: sum(records.map((r) => r.facts.humanMinutes)), k: records.length, n: records.length,
    unitCount: records.length, ...(ctx.includeUnits ? { units } : {}),
  })
}

export const TASK_FAMILY_METRICS = Object.freeze({
  'areview.attempts-mean': attemptsMean,
  'areview.retry-cost-share': retryCostShare,
  'areview.human-minutes': humanMinutes,
})
