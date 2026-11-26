// Attempt-round helpers (SPEC D3): append a try and keep the totals equal to the attempt sums. Pure.
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v)

const sum = (values) => values.reduce((s, v) => s + v, 0)

// → { attempt, elapsed_seconds, llm_cost_usd }; the cost is null when any attempt's is unknown.
export const totalsOf = (attempts) => {
  const costs = attempts.map((a) => a.llm_cost_usd)
  return {
    attempt: attempts.length,
    elapsed_seconds: sum(attempts.map((a) => a.elapsed_seconds)),
    llm_cost_usd: costs.every(isNumber) ? sum(costs) : null,
  }
}

// A new record with `attempt` appended as number attempts.length + 1; earlier entries are kept as is.
export const appendAttempt = (record, attempt) => {
  const attempts = [...record.attempts, { ...attempt, n: record.attempts.length + 1 }]
  return { ...record, attempts, ...totalsOf(attempts) }
}
