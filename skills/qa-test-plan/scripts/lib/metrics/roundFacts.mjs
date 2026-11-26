// Which plan facts a plan_round record carries (SPEC-plan-run-metrics M2) — PURE.
// The counts read from disk now (cases, questions, has a model) describe the plan as it is today, so
// they go on the last closed round only. An earlier round keeps the counts of its own existing record,
// or nulls when it has none: today's counts are never back-dated onto an old round.

const numberOrNull = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const flagToBool = (v) => (v === 1 ? true : v === 0 ? false : null)
const NO_FACTS = Object.freeze({ cases: null, questions: null, hasModel: null })

/** n, lastN (the last closed round), current facts, existing record (or null) → buildPlanRoundRecord facts. */
export const roundFactsOf = ({ n, lastN, current, existing }) => {
  if (n === lastN) return current
  if (!existing?.context) return { ...NO_FACTS }
  const { cases, questions, has_model: hasModel } = existing.context
  return { cases: numberOrNull(cases), questions: numberOrNull(questions), hasModel: flagToBool(hasModel), productArea: existing.product_area }
}

/** readTaskMetrics results, folder → { [n]: record } for this folder's valid plan_round records. */
export const existingRoundRecords = (results, folder) => {
  const prefix = `plan_round:${folder}:r`
  return Object.fromEntries(results
    .filter((r) => r.errors.length === 0 && r.record?.task_type === 'plan_round' && typeof r.record.task_id === 'string')
    .filter((r) => r.record.task_id.startsWith(prefix) && /^\d+$/.test(r.record.task_id.slice(prefix.length)))
    .map((r) => [Number(r.record.task_id.slice(prefix.length)), r.record]))
}
