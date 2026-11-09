import { CASE_MODES, UI_CASE_MODES, V2_PROCEDURE_KEYS, V2_STEP_KEYS, V3_STEP_KEYS } from './schema.mjs'
import { isPlainObject } from './canonicalize.mjs'
import { exactKeyErrors } from './validateKeys.mjs'

export function caseModeErrors(modes, prefix) {
  const field = `${prefix}.modes`
  if (!Array.isArray(modes) || modes.length === 0) {
    return [`${field} must be a non-empty array`]
  }
  const valueErrors = modes.flatMap((mode, index) => (
    CASE_MODES.includes(mode) ? [] : [`${field}[${index}] must be authoring, consumption or api`]
  ))
  const mixed = modes.includes('api') && modes.some((mode) => UI_CASE_MODES.includes(mode))
    ? [`${field} must not combine api with authoring or consumption`]
    : []
  if (new Set(modes).size === modes.length) return [...valueErrors, ...mixed]
  return [...valueErrors, ...mixed, `${field} must be unique`]
}

export function sourceRequirementIdErrors(ids, prefix) {
  const field = `${prefix}.source_requirement_ids`
  if (!Array.isArray(ids) || ids.length === 0) {
    return [`${field} must be a non-empty array`]
  }
  return ids.flatMap((id, index) => (
    typeof id === 'string' && id.trim() !== ''
      ? []
      : [`${field}[${index}] must be a non-empty string`]
  ))
}

function stepErrors(step, field, { allowClaimKeys = false } = {}) {
  if (!isPlainObject(step)) return [`${field} must be an object`]
  if (!allowClaimKeys) {
    const errors = exactKeyErrors(step, V2_STEP_KEYS, field)
    for (const key of V2_STEP_KEYS) {
      if (typeof step[key] !== 'string' || step[key].trim() === '') {
        errors.push(`${field}.${key} must be a non-empty string`)
      }
    }
    return errors
  }
  const extra = Object.keys(step).filter((key) => !V3_STEP_KEYS.includes(key))
  const missing = V2_STEP_KEYS.filter((key) => !Object.hasOwn(step, key))
  const errors = extra.length > 0 || missing.length > 0
    ? [`${field} must have keys action, expected, and optional claim_keys`]
    : []
  for (const key of V2_STEP_KEYS) {
    if (typeof step[key] !== 'string' || step[key].trim() === '') {
      errors.push(`${field}.${key} must be a non-empty string`)
    }
  }
  if (Object.hasOwn(step, 'claim_keys') && !Array.isArray(step.claim_keys)) {
    errors.push(`${field}.claim_keys must be an array`)
  }
  return errors
}

function stringListErrors(value, field) {
  if (!Array.isArray(value)) return [`${field} must be an array of strings`]
  return value.flatMap((item, index) => (
    typeof item === 'string' ? [] : [`${field}[${index}] must be a string`]
  ))
}

function procedureStepErrors(steps, field, options) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return [`${field} must be a non-empty array`]
  }
  return steps.flatMap((step, index) => stepErrors(step, `${field}[${index}]`, options))
}

export function procedureErrors(procedure, prefix, options) {
  const field = `${prefix}.procedure`
  if (!isPlainObject(procedure)) return [`${field} must be an object`]
  return [
    ...exactKeyErrors(procedure, V2_PROCEDURE_KEYS, field),
    ...stringListErrors(procedure.preconditions, `${field}.preconditions`),
    ...procedureStepErrors(procedure.steps, `${field}.steps`, options),
    ...stringListErrors(procedure.cleanup, `${field}.cleanup`),
    ...stringListErrors(procedure.oracle_refs, `${field}.oracle_refs`),
  ]
}

export function selectedCaseProcedureErrors(cases, options) {
  if (!Array.isArray(cases)) return []
  return cases.flatMap((item, index) => {
    if (!isPlainObject(item)) return []
    const prefix = `selected_cases[${index}]`
    return [
      ...caseModeErrors(item.modes, prefix),
      ...sourceRequirementIdErrors(item.source_requirement_ids, prefix),
      ...procedureErrors(item.procedure, prefix, options),
    ]
  })
}
