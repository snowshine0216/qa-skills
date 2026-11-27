// The attempt-round rules of qa-task-metrics/v1 (SPEC D3 "Attempt round"). Pure.
// attempt === attempts.length, attempts[i].n === i + 1, and the top-level elapsed_seconds and
// llm_cost_usd are the sums over attempts; cost is null exactly when the source is unavailable.
import { ATTEMPT_KEYS, ATTEMPT_OPTIONAL_KEYS, COST_SOURCES, COST_UNAVAILABLE, SUM_TOLERANCE } from './schema.mjs'
import { THINKING_EFFORT } from './thinkingEffort.mjs'
import { checkPresent, finiteNumber, isNumber, isPlainObject, nonEmptyString, requiredKeys, timestamp, unknownKeys } from './checks.mjs'

const costRule = (unavailable) => (v, path) => {
  if (unavailable) return v === null ? [] : [`${path}: must be null when llm_cost_source is unavailable`]
  if (v === null) return [`${path}: may be null only when llm_cost_source is unavailable`]
  return finiteNumber(v, path)
}

const sourceRule = (v, path) => (COST_SOURCES.includes(v) ? [] : [`${path}: must be one of ${COST_SOURCES.join(', ')}`])

const effortRule = (v, path) => (typeof v === 'string' && THINKING_EFFORT.test(v) ? [] : [`${path}: must be one effort level or levels joined by /`])

const attemptRules = (unavailable) => ({
  cost_source: sourceRule, thinking_effort: effortRule, kind: nonEmptyString, started_at: timestamp, ended_at: timestamp, outcome: nonEmptyString,
  model: nonEmptyString, elapsed_seconds: finiteNumber, llm_cost_usd: costRule(unavailable),
})

const attemptErrors = (attempt, i, unavailable) => {
  const path = `attempts[${i}]`
  if (!isPlainObject(attempt)) return [`${path}: must be an object`]
  const order = 'n' in attempt && attempt.n !== i + 1 ? [`${path}.n: must be ${i + 1}`] : []
  return [
    ...requiredKeys(attempt, ATTEMPT_KEYS, path), ...unknownKeys(attempt, [...ATTEMPT_KEYS, ...ATTEMPT_OPTIONAL_KEYS], path),
    ...order, ...checkPresent(attempt, attemptRules(unavailable), path),
  ]
}

const sumOf = (attempts, key) => {
  const values = attempts.map((a) => a?.[key])
  return values.every(isNumber) ? values.reduce((s, v) => s + v, 0) : null
}

const shown = (n) => Number(n.toFixed(6))

const sumError = (record, attempts, key) => {
  const sum = sumOf(attempts, key)
  if (!(key in record) || sum === null || !isNumber(record[key])) return []
  return Math.abs(record[key] - sum) <= SUM_TOLERANCE ? [] : [`${key}: must equal the sum over attempts (${shown(sum)})`]
}

const countError = (record, attempts) => {
  if (!('attempt' in record)) return []
  if (!Number.isInteger(record.attempt)) return [] // reported by the field rule
  return record.attempt === attempts.length ? [] : [`attempt: must equal attempts.length (${attempts.length})`]
}

export const attemptsErrors = (record) => {
  if (!('attempts' in record)) return []
  const { attempts } = record
  if (!Array.isArray(attempts)) return ['attempts: must be an array']
  if (attempts.length === 0) return ['attempts: must hold at least one attempt']
  const unavailable = record.llm_cost_source === COST_UNAVAILABLE
  return [
    ...attempts.flatMap((a, i) => attemptErrors(a, i, unavailable)),
    ...countError(record, attempts),
    ...sumError(record, attempts, 'elapsed_seconds'),
    ...sumError(record, attempts, 'llm_cost_usd'),
  ]
}

export const topCostErrors = (record) => ('llm_cost_usd' in record ? costRule(record.llm_cost_source === COST_UNAVAILABLE)(record.llm_cost_usd, 'llm_cost_usd') : [])
