// formal.cost.model-share (SPEC-scorecard-formal-tab §2, SPEC-records-only T38): USD in the model steps
// (model-author, model-run, coverage) ÷ USD of the plan round, over qa-test-plan plan_round records with traced
// steps (recordSteps.mjs; a backfilled '(not recorded)' record has no split). Pure. A share of sums, not a k/n:
// its units are the plan rounds (each one counted, k = n), the value is Σ model ÷ Σ round, and `share`
// carries both sums. A round whose model-step or total USD is unknown is pending, never 0.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { byLane, unit } from './joins.mjs'
import { isTraced } from './recordSteps.mjs'
import { reasonFrom } from './unitReasons.mjs'

export const MODEL_STEPS = Object.freeze(['model-author', 'model-run', 'coverage'])
const isUsd = (v) => typeof v === 'number' && Number.isFinite(v)

const REASONS = Object.freeze({
  priced: (s) => `model steps $${s.part.toFixed(2)} of $${s.whole.toFixed(2)}`,
  unknown: () => 'a model step or the run total has no USD yet',
})

// A plan_round record row → { part, whole } or null when any needed USD is unknown.
export const runShare = (row) => {
  const model = (row.facts.steps ?? []).filter((s) => MODEL_STEPS.includes(s.name))
  const whole = row.facts.costUsd
  if (!isUsd(whole) || !model.every((s) => isUsd(s.llm_cost_usd))) return null
  return { part: model.reduce((sum, s) => sum + s.llm_cost_usd, 0), whole }
}

const tracedPlanRuns = (rows) => byLane(rows, 'task-metric')
  .filter((r) => r.facts?.skill === 'qa-test-plan' && r.facts.taskType === 'plan_round' && isTraced(r.facts.steps))

const unitOf = (row) => {
  const share = runShare(row)
  return share ? { ...unit(row, true, undefined, reasonFrom(REASONS, 'priced', share)), share } : unit(row, null, undefined, reasonFrom(REASONS, 'unknown'))
}

const sumShares = (units) => units.filter((u) => u.share).reduce((acc, u) => ({ part: acc.part + u.share.part, whole: acc.whole + u.share.whole }), { part: 0, whole: 0 })

export const modelShareMetric = (rows, ctx) => {
  const units = tracedPlanRuns(rows).map(unitOf)
  const result = buildResult(catalogEntry('formal.cost.model-share'), units, ctx)
  if (!['ok', 'partial'].includes(result.state)) return result
  const shown = units.filter((u) => !ctx.unitFilter || ctx.unitFilter(u.row))
  const sums = sumShares(shown)
  if (sums.whole <= 0) return { ...result, state: 'unavailable', reason: 'NO_PRICED_RUN', value: null, ci: null }
  return { ...result, value: sums.part / sums.whole, ci: null, share: { ...sums, unit: 'usd' } }
}
