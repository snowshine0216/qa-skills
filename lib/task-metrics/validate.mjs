// validateTaskMetrics: the qa-task-metrics/v1 validator (SPEC D3). Pure: errors[], empty = valid.
// runDir (optional) also resolves each evidence path against the run folder; existence is checked
// by the writer (writeIo.mjs), the I/O boundary.
import { attemptsErrors, topCostErrors } from './attemptRules.mjs'
import {
  booleanOrNull, checkPresent, finiteNumber, isPlainObject, nonEmptyString, requiredKeys, stringOrNull, timestamp, unknownKeys,
} from './checks.mjs'
import { evidenceErrors, negativeNumbers, secretErrors } from './safety.mjs'
import { stepsErrors } from './stepRules.mjs'
import { sourceErrors } from './sourceRules.mjs'
import { COST_SOURCES, EVALUATION_KEYS, REQUIRED_KEYS, SCHEMA, TOP_LEVEL_KEYS, VERDICTLESS_TASK_TYPES } from './schema.mjs'

const schemaRule = (v, path) => (v === SCHEMA ? [] : [`${path}: must be "${SCHEMA}"`])
const sourceRule = (v, path) => (COST_SOURCES.includes(v) ? [] : [`${path}: must be one of ${COST_SOURCES.join(', ')}`])
const integerRule = (v, path) => (Number.isInteger(v) ? [] : [`${path}: must be an integer`])

const verdictRule = (taskType) => (v, path) => {
  if (v !== null) return nonEmptyString(v, path)
  return VERDICTLESS_TASK_TYPES.includes(taskType) ? [] : [`${path}: may be null only for a ${VERDICTLESS_TASK_TYPES.join(', ')}`]
}

const evaluationRule = (v, path) => {
  if (!isPlainObject(v)) return [`${path}: must be an object`]
  const rules = { outcome_correct: booleanOrNull, evidence_sufficient: booleanOrNull, failure_category: stringOrNull }
  return [...requiredKeys(v, EVALUATION_KEYS, path), ...unknownKeys(v, EVALUATION_KEYS, path), ...checkPresent(v, rules, path)]
}

const contextValue = (v, path) => (v === null || typeof v === 'string' || Number.isFinite(v) ? [] : [`${path}: must be a string, number or null`])

const contextRule = (v, path) => {
  if (!isPlainObject(v)) return [`${path}: must be a flat object`]
  return Object.entries(v).flatMap(([k, child]) => contextValue(child, `${path}.${k}`))
}

// Field rules; attempt, attempts and llm_cost_usd are checked by attemptRules.mjs.
const fieldRules = (record) => ({
  schema: schemaRule, skill: nonEmptyString, task_id: nonEmptyString, run_id: nonEmptyString,
  task_type: nonEmptyString, model: nonEmptyString, harness_version: nonEmptyString, product_area: nonEmptyString,
  build_id: stringOrNull, platform_version: stringOrNull, agent_verdict: verdictRule(record.task_type),
  reference_verdict: stringOrNull, round_id: nonEmptyString, human_intervention_minutes: finiteNumber,
  elapsed_seconds: finiteNumber, llm_cost_source: sourceRule, evaluation: evaluationRule, context: contextRule,
  recorded_at: timestamp, attempt: integerRule,
})

export const validateTaskMetrics = (record, { runDir } = {}) => {
  if (!isPlainObject(record)) return ['(root): must be an object']
  return [
    ...requiredKeys(record, REQUIRED_KEYS, ''),
    ...unknownKeys(record, TOP_LEVEL_KEYS, ''),
    ...checkPresent(record, fieldRules(record), ''),
    ...topCostErrors(record),
    ...attemptsErrors(record),
    ...stepsErrors(record),
    ...sourceErrors(record),
    ...('evidence' in record ? evidenceErrors(record.evidence, runDir) : []),
    ...negativeNumbers(record),
    ...secretErrors(record),
  ]
}
