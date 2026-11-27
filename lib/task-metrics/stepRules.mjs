// The steps rules of qa-task-metrics/v1 (SPEC-contract-ext C1). Pure. steps is optional; when present it
// holds at least one step, each step's cost follows the record's cost source (null exactly when the
// record is unavailable; tokens may stay known), and a priced record's step costs sum to its cost.
// Negative numbers and secrets are caught record-wide (safety.mjs).
import { COST_UNAVAILABLE, STEP_GROUPS, STEP_KEYS, STEP_OPTIONAL_KEYS, STEP_STATUSES, SUM_TOLERANCE } from './schema.mjs'
import { checkPresent, finiteNumber, isNumber, isPlainObject, nonEmptyString, requiredKeys, stringOrNull, unknownKeys } from './checks.mjs'

const ALL_STEP_KEYS = Object.freeze([...STEP_KEYS, ...STEP_OPTIONAL_KEYS])

const oneOf = (allowed) => (v, path) => (allowed.includes(v) ? [] : [`${path}: must be one of ${allowed.join(', ')}`])
const numberOrNull = (v, path) => (v === null || isNumber(v) ? [] : [`${path}: must be a finite number or null`])

const stepCostRule = (unavailable) => (v, path) => {
  if (unavailable) return v === null ? [] : [`${path}: must be null when llm_cost_source is unavailable`]
  if (v === null) return [`${path}: may be null only when llm_cost_source is unavailable`]
  return finiteNumber(v, path)
}

const stepRules = (unavailable) => ({
  name: nonEmptyString, group: oneOf(STEP_GROUPS), llm_cost_usd: stepCostRule(unavailable), tokens: numberOrNull,
  ai_seconds: numberOrNull, wall_seconds: numberOrNull, machine_seconds: numberOrNull, phase: nonEmptyString, status: oneOf(STEP_STATUSES),
  model: stringOrNull, effort: stringOrNull,
})

const stepErrors = (step, i, unavailable) => {
  const path = `steps[${i}]`
  if (!isPlainObject(step)) return [`${path}: must be an object`]
  return [...requiredKeys(step, STEP_KEYS, path), ...unknownKeys(step, ALL_STEP_KEYS, path), ...checkPresent(step, stepRules(unavailable), path)]
}

const sumError = (record, steps) => {
  const costs = steps.map((s) => s?.llm_cost_usd)
  if (!isNumber(record.llm_cost_usd) || !costs.every(isNumber)) return []
  const sum = costs.reduce((a, b) => a + b, 0)
  return Math.abs(sum - record.llm_cost_usd) <= SUM_TOLERANCE ? [] : [`steps: llm_cost_usd must sum to the record llm_cost_usd (${Number(sum.toFixed(6))})`]
}

export const stepsErrors = (record) => {
  if (!('steps' in record)) return []
  const { steps } = record
  if (!Array.isArray(steps)) return ['steps: must be an array']
  if (steps.length === 0) return ['steps: must hold at least one step']
  const unavailable = record.llm_cost_source === COST_UNAVAILABLE
  return [...steps.flatMap((s, i) => stepErrors(s, i, unavailable)), ...sumError(record, steps)]
}
