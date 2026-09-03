import { createHash } from 'node:crypto'

export const AUTOMATION_REQUIREMENTS_VERSION = 'qa-automation-requirements/v2'
export const AUTOMATION_REQUIREMENTS_FILENAME = 'qa_automation_requirements.json'
export const DISPOSITION_KINDS = Object.freeze(['e2e_candidate', 'lower_level', 'manual', 'deferred'])
export const REQUIREMENT_ID_RE = /^req_[0-9a-f]{8}$/

export const TOP_LEVEL_KEYS = Object.freeze([
  'version', 'feature_id', 'plan_sha256', 'clarification_sha256', 'requirements',
])
export const REQUIREMENT_KEYS = Object.freeze([
  'id', 'source', 'priority', 'targets', 'iterates', 'fixture_refs', 'steps', 'disposition',
])
export const SOURCE_KEYS = Object.freeze(['scenario_id', 'title', 'references'])
export const TARGET_KEYS = Object.freeze(['surface', 'mode'])
export const STEP_KEYS = Object.freeze(['action', 'expected', 'claim_keys'])
export const ITERATE_KEYS = Object.freeze(['dimension', 'values'])
export const DISPOSITION_KEYS = Object.freeze(['kind', 'evidence'])

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

export const planSha256 = (planText) => createHash('sha256').update(String(planText)).digest('hex')

export function extraOrMissingKeys(value, allowed) {
  const keys = isRecord(value) ? Object.keys(value) : []
  return {
    extra: keys.filter((key) => !allowed.includes(key)),
    missing: [...allowed].filter((key) => !keys.includes(key)),
  }
}

export function exactKeyFailures(value, allowed, label) {
  if (!isRecord(value)) return [`${label} must be an object`]
  const { extra, missing } = extraOrMissingKeys(value, allowed)
  return [
    ...missing.map((key) => `${label} missing key "${key}"`),
    ...extra.map((key) => `${label} has unknown key "${key}"`),
  ]
}
