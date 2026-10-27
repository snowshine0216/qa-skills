import { reconcileCoverage } from '../coverage/reconcileCoverage.mjs'
import { isPlainObject } from './canonicalize.mjs'
import {
  COVERAGE_MAP_KEYS,
  V2_STEP_KEYS,
  WDIO_REQUIREMENT_KEYS,
  WDIO_REQUIREMENT_SOURCE_KINDS,
  WDIO_TARGET_KEYS,
} from './schema.mjs'
import { exactKeyErrors } from './validateKeys.mjs'

function nonEmptyStringErrors(value, field) {
  if (typeof value === 'string' && value.trim() !== '') return []
  return [`${field} must be a non-empty string`]
}

function targetErrors(target, field) {
  if (!isPlainObject(target)) return [`${field} must be an object`]
  return [
    ...exactKeyErrors(target, WDIO_TARGET_KEYS, field),
    ...nonEmptyStringErrors(target.surface, `${field}.surface`),
    ...nonEmptyStringErrors(target.mode, `${field}.mode`),
  ]
}

function stepErrors(step, field) {
  if (!isPlainObject(step)) return [`${field} must be an object`]
  return [
    ...exactKeyErrors(step, V2_STEP_KEYS, field),
    ...nonEmptyStringErrors(step.action, `${field}.action`),
    ...nonEmptyStringErrors(step.expected, `${field}.expected`),
  ]
}

export function requirementErrors(row, index) {
  const prefix = `requirements[${index}]`
  if (!isPlainObject(row)) return [`${prefix} must be an object`]
  const errors = exactKeyErrors(row, WDIO_REQUIREMENT_KEYS, prefix)
  errors.push(...nonEmptyStringErrors(row.id, `${prefix}.id`))
  if (!WDIO_REQUIREMENT_SOURCE_KINDS.includes(row.source_kind)) {
    errors.push(`${prefix}.source_kind must be plan, qpo_sidecar, e2e_table, or operator_request`)
  }
  errors.push(...nonEmptyStringErrors(row.title, `${prefix}.title`))
  errors.push(...nonEmptyStringErrors(row.priority, `${prefix}.priority`))
  if (!Array.isArray(row.targets)) errors.push(`${prefix}.targets must be an array`)
  else errors.push(...row.targets.flatMap((target, i) => targetErrors(target, `${prefix}.targets[${i}]`)))
  if (!Array.isArray(row.steps)) errors.push(`${prefix}.steps must be an array`)
  else errors.push(...row.steps.flatMap((step, i) => stepErrors(step, `${prefix}.steps[${i}]`)))
  return errors
}

function coverageRowKeyErrors(row, index) {
  const prefix = `coverage_map[${index}]`
  if (!isPlainObject(row)) return [`${prefix} must be an object`]
  const errors = exactKeyErrors(row, COVERAGE_MAP_KEYS, prefix)
  if (!Array.isArray(row.case_ids)) errors.push(`${prefix}.case_ids must be an array`)
  if (!Array.isArray(row.evidence_refs)) errors.push(`${prefix}.evidence_refs must be an array`)
  if (typeof row.rationale !== 'string') errors.push(`${prefix}.rationale must be a string`)
  return errors
}

export function coverageLedgerErrors(contract) {
  const errors = []
  if (!Array.isArray(contract.requirements)) errors.push('requirements must be an array')
  else errors.push(...contract.requirements.flatMap(requirementErrors))
  if (!Array.isArray(contract.coverage_map)) errors.push('coverage_map must be an array')
  else errors.push(...contract.coverage_map.flatMap(coverageRowKeyErrors))
  if (!Array.isArray(contract.requirements) || !Array.isArray(contract.coverage_map)) return errors
  const reconciled = reconcileCoverage({
    requirements: contract.requirements,
    coverage_map: contract.coverage_map,
    selected_cases: contract.selected_cases,
  })
  if (!reconciled.ok) errors.push(...reconciled.errors)
  return errors
}
