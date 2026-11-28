// Per-task step records for automation-review task metrics. Pure.

const numberOrNull = (value) => (Number.isFinite(value) ? value : null)
const sumKnown = (values) => (values.every(Number.isFinite) ? values.reduce((sum, value) => sum + value, 0) : null)

export const share = (value, count) => (Number.isFinite(value) ? value / Math.max(1, count) : null)

export const sumUsage = (...parts) => ({
  tokens: sumKnown(parts.map((part) => numberOrNull(part?.tokens))),
  aiSeconds: sumKnown(parts.map((part) => numberOrNull(part?.aiSeconds))),
})

export const requestUsage = (request) => ({
  tokens: share(request?.tokens, request?.caseIds?.length),
  aiSeconds: share(request?.aiSeconds, request?.caseIds?.length),
})

export const stepOf = (attempt, usage, group = 'agent') => ({
  name: attempt.kind, group, llm_cost_usd: attempt.llm_cost_usd,
  tokens: numberOrNull(usage?.tokens), ai_seconds: numberOrNull(usage?.aiSeconds),
  wall_seconds: attempt.elapsed_seconds, machine_seconds: null,
  model: attempt.model ?? null, effort: attempt.thinking_effort ?? null,
})

export const withSteps = (record, steps) => ({
  ...record,
  steps: record.llm_cost_source === 'unavailable'
    ? steps.map((step) => ({ ...step, llm_cost_usd: null }))
    : steps,
})
