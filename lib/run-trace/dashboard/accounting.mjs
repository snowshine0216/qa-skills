// Pure accounting projections for the dashboard view model.
import { costUsdForCall } from '../metrics/rateAuthority.mjs'

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const orNull = (value) => (value === undefined ? null : value)

const measuredValue = (field) => (
  isObject(field) && field.measurable === true && isObject(field.value) ? field.value : null
)

const tokenComponent = (field, name) => {
  const value = measuredValue(field)?.[name]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function projectTokenUsage(field) {
  const input = tokenComponent(field, 'input')
  const output = tokenComponent(field, 'output')
  return {
    tokens_input: input,
    tokens_output: output,
    tokens_total: input !== null && output !== null ? input + output : null,
    tokens_cache_read: tokenComponent(field, 'cache_read'),
    tokens_cache_creation: tokenComponent(field, 'cache_creation'),
    tokens_reason: isObject(field) ? orNull(field.reason) : null,
  }
}

const parsedAttemptTiming = (attempt) => ({
  id: attempt.key,
  outcome: attempt.outcome,
  opened: Date.parse(String(attempt.opened_at ?? '')),
  ended: Date.parse(String(attempt.ended_at ?? '')),
})

function timingIssue({ id, outcome, opened, ended }) {
  if (['open', 'paused'].includes(outcome)) return `${id} is ${outcome}`
  if (!Number.isFinite(opened) || !Number.isFinite(ended)) return `${id} has missing or malformed timestamps`
  if (opened < 0 || ended < 0) return `${id} has a negative timestamp`
  if (ended < opened) return `${id} closes before it opens`
  return null
}

export function phaseWallTime(attempts) {
  if (attempts.length === 0) {
    return { wall_time_ms: 0, wall_time_reason: null, wall_time_affected_attempt_ids: [] }
  }
  const timings = attempts.map(parsedAttemptTiming)
  const invalid = timings.map((timing) => ({ id: timing.id, issue: timingIssue(timing) })).filter(({ issue }) => issue)
  if (invalid.length > 0) {
    return {
      wall_time_ms: null,
      wall_time_reason: `phase wall time is unmeasured: ${invalid.map(({ issue }) => issue).join('; ')}`,
      wall_time_affected_attempt_ids: invalid.map(({ id }) => id),
    }
  }
  return {
    wall_time_ms: Math.max(...timings.map(({ ended }) => ended)) - Math.min(...timings.map(({ opened }) => opened)),
    wall_time_reason: null,
    wall_time_affected_attempt_ids: [],
  }
}

const knownSum = (calls, field) => {
  const known = calls.map((call) => call[field]).filter((value) => value !== null)
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) : null
}

const zeroTokenAccounting = () => ({
  tokens_input: 0, tokens_output: 0, tokens_total: 0,
  tokens_cache_read: 0, tokens_cache_creation: 0,
  fully_measured_call_count: 0, partially_measured_call_count: 0,
  unmeasured_call_count: 0, unmeasured_call_ids: [],
})

const scalar = (field) => (isObject(field) && field.measurable === true ? field.value : undefined)

export function projectHeadlineCost({ usd, status, reason } = {}) {
  const statusValue = scalar(status) ?? null
  const reasonValue = scalar(reason) ?? (isObject(usd) && usd.measurable !== true ? usd.reason : null) ?? null
  if (statusValue === 'unavailable') {
    return { llm_cost_usd: null, llm_cost_status: 'unavailable', llm_cost_reason: reasonValue }
  }
  const usdValue = typeof scalar(usd) === 'number' ? usd.value : null
  if (statusValue === 'none') {
    return { llm_cost_usd: usdValue ?? 0, llm_cost_status: 'none', llm_cost_reason: reasonValue }
  }
  return { llm_cost_usd: usdValue, llm_cost_status: statusValue, llm_cost_reason: reasonValue }
}

export function projectCallCost(call) {
  const priced = costUsdForCall(call)
  return { cost_usd: priced.usd, cost_status: priced.status, cost_reason: priced.reason }
}

export function phaseTokenAccounting(calls) {
  if (calls.length === 0) return zeroTokenAccounting()
  const fullyMeasured = calls.filter((call) => call.tokens_input !== null && call.tokens_output !== null)
  const partiallyMeasured = calls.filter((call) => (call.tokens_input !== null) !== (call.tokens_output !== null))
  const unmeasured = calls.filter((call) => call.tokens_input === null || call.tokens_output === null)
  const input = knownSum(calls, 'tokens_input')
  const output = knownSum(calls, 'tokens_output')
  return {
    tokens_input: input,
    tokens_output: output,
    tokens_total: input !== null || output !== null ? (input ?? 0) + (output ?? 0) : null,
    tokens_cache_read: knownSum(calls, 'tokens_cache_read'),
    tokens_cache_creation: knownSum(calls, 'tokens_cache_creation'),
    fully_measured_call_count: fullyMeasured.length,
    partially_measured_call_count: partiallyMeasured.length,
    unmeasured_call_count: unmeasured.length,
    unmeasured_call_ids: unmeasured.map((call) => call.call_id),
  }
}
