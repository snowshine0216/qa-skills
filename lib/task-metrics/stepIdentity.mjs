// Every step that spent LLM tokens or money names its model and effort (owner, 2026-11-30). Pure.
// A step builder fills model / effort from the requests inside the step's window; a step whose window held none
// (a subagent's stage, '(between steps)', a priced step with no request lines) takes the session's identity: the
// same model and effort the record's attempts carry. A step that spent nothing (a human gate, a script step) keeps
// none, and a known value is never replaced.
const UNKNOWN_MODELS = new Set(['none', 'unknown', ''])
const known = (model) => typeof model === 'string' && !UNKNOWN_MODELS.has(model)
const spent = (step) => (typeof step.llm_cost_usd === 'number' && step.llm_cost_usd > 0) || (typeof step.tokens === 'number' && step.tokens > 0)

const fillStep = (identity) => (step) => {
  if (!spent(step)) return step
  const model = known(step.model) ? step.model : identity.model
  const effort = typeof step.effort === 'string' ? step.effort : identity.effort
  return {
    ...step,
    ...(known(model) ? { model } : {}),
    ...(typeof effort === 'string' ? { effort } : {}),
  }
}

/** steps (or null), { model, effort } (the session identity) → new steps with each spending step's model and effort filled. */
export const withStepIdentity = (steps, identity) => (Array.isArray(steps) ? steps.map(fillStep(identity ?? {})) : steps)
