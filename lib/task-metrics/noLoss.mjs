// A rewrite of a task-metrics record never loses what an earlier write measured. Pure.
// A record's session transcript can be deleted after it was priced; a later rebuild then reads no usage and would
// replace a known cost with 'unavailable' and a named model with 'unknown'. writeTaskMetrics refuses such a write
// (the earlier file stays) so every skill writer reports it as a warning instead.
const UNKNOWN_MODELS = new Set(['unknown', 'none', 'no-llm', ''])
const isKnownCost = (r) => typeof r?.llm_cost_usd === 'number' && Number.isFinite(r.llm_cost_usd)
const isKnownModel = (r) => typeof r?.model === 'string' && !UNKNOWN_MODELS.has(r.model)

/** previous record (or null), next record → the losses a write would cause ([] = safe). */
export const lossErrors = (previous, next) => {
  if (!previous) return []
  return [
    ...(isKnownCost(previous) && !isKnownCost(next) ? [`llm_cost_usd: would replace a known cost (${previous.llm_cost_usd}) with unavailable`] : []),
    ...(isKnownModel(previous) && !isKnownModel(next) ? [`model: would replace ${previous.model} with ${next?.model}`] : []),
  ]
}
