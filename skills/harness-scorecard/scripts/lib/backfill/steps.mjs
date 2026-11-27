// Record steps for the task-metrics backfill (design-backfill.md T35). Pure. A traced run's raw run-cost steps
// ({ name, status, usd, tokens, aiMs, wallMs }, choose.mjs) become qa-task-metrics/v1 steps with the groups
// qa-test-plan's record builder uses (owner-review gate; model-author, model-run, coverage TLA+; pbt PBT); the
// usage between steps keeps lib/task-metrics' '(between steps)' name in the 'unrecorded' group. A run with no
// per-step split gets one '(not recorded)' step holding its whole cost.
import { BETWEEN_STEPS } from '../../../../../lib/task-metrics/ownCost.mjs'
import { STEP_STATUSES } from '../../../../../lib/task-metrics/schema.mjs'
import { NOT_RECORDED } from '../metrics/recordSteps.mjs'

export { NOT_RECORDED }
export const UNRECORDED_GROUP = 'unrecorded'

const GROUPS = Object.freeze({ 'owner-review': 'gate', 'model-author': 'tla', 'model-run': 'tla', coverage: 'tla', pbt: 'pbt' })

const isBetween = (step) => step.status === 'between' || step.name === BETWEEN_STEPS
const seconds = (ms) => (Number.isFinite(ms) ? Math.round(ms / 1000) : null)
const numberOrNull = (v) => (Number.isFinite(v) ? v : null)

/** step name → its record group. */
export const groupOfStep = (name) => GROUPS[name] ?? 'agent'

const recordStepOf = (unavailable) => (step) => {
  const between = isBetween(step)
  return {
    name: between ? BETWEEN_STEPS : step.name, group: between ? UNRECORDED_GROUP : groupOfStep(step.name),
    llm_cost_usd: unavailable ? null : numberOrNull(step.usd), tokens: numberOrNull(step.tokens),
    ai_seconds: seconds(step.aiMs), wall_seconds: seconds(step.wallMs), machine_seconds: null,
    ...(!between && STEP_STATUSES.includes(step.status) ? { status: step.status } : {}),
  }
}

/** raw run-cost steps, { unavailable } → record steps (costs null on an unavailable record). */
export const recordStepsOf = (rawSteps, { unavailable = false } = {}) => rawSteps.map(recordStepOf(unavailable))

/** { usd, tokens } → the one step of a run whose ledger cost has no per-step split. */
export const notRecordedStep = ({ usd, tokens }) => ({
  name: NOT_RECORDED, group: UNRECORDED_GROUP, llm_cost_usd: usd, tokens: numberOrNull(tokens), ai_seconds: null, wall_seconds: null, machine_seconds: null,
})
