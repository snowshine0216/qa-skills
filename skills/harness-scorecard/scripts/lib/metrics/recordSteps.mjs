// The steps of a task-metric row (readers/taskmetrics/rows.mjs facts.steps), read the way the record says
// (SPEC-records-only, T38). Pure. A record is traced when it carries at least one step other than the
// backfill's '(not recorded)' (a run whose cost had no per-step split). A step's view keeps its numbers in ms;
// a gate step's wall time is its gate wait (the record has no other gate figure per step). Unknown stays null.
// The backfill (backfill/steps.mjs) writes this name; it is defined here so no metric imports the backfill tool.
export const NOT_RECORDED = '(not recorded)'

const GATE_GROUP = 'gate'
const msOf = (seconds) => (Number.isFinite(seconds) ? seconds * 1000 : null)
const numberOrNull = (v) => (Number.isFinite(v) ? v : null)

const sum = (values) => values.reduce((total, v) => total + v, 0)

/** facts.steps, a step field ('ai_seconds', 'tokens') → the sum of its finite values; null when no step has one (unknown, never 0). */
export const stepTotal = (steps, field) => {
  const known = (Array.isArray(steps) ? steps : []).map((s) => s[field]).filter(Number.isFinite)
  return known.length ? sum(known) : null
}

/** facts.steps → true when one step is a recorded step, not '(not recorded)'. */
export const isTraced = (steps) => Array.isArray(steps) && steps.some((s) => s.name !== NOT_RECORDED)

/** A record step, the record's cost source → { name, status, group, phase, usd, usdSource, tokens, aiMs, wallMs, gateWaitMs }. */
export const stepView = (step, costSource) => {
  const usd = numberOrNull(step.llm_cost_usd)
  const wallMs = msOf(step.wall_seconds)
  return {
    name: step.name, status: step.status ?? null, group: step.group ?? null, phase: step.phase ?? null,
    usd, usdSource: usd === null ? null : costSource ?? null, tokens: numberOrNull(step.tokens),
    aiMs: msOf(step.ai_seconds), wallMs, gateWaitMs: step.group === GATE_GROUP ? wallMs : 0, shared: false,
  }
}
