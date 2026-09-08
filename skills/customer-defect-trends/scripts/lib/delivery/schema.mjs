export const SCHEMA_VERSION = 'customer-defect-trends-delivery-census/v1'

export const SOURCE_POLICY_VERSION = 'customer-defect-trends-delivery-source/v1'

export const CHANGE_CATEGORIES = Object.freeze([
  'feature',
  'maintenance',
  'repair',
  'dependency',
  'configuration',
])

export const OUTCOMES = Object.freeze([
  'escape',
  'no-known-escape',
  'unresolved',
  'immature',
])

export const ROLES = Object.freeze([
  'candidate',
  'repair',
  'introducing',
  'exposing',
  'unknown',
])

export const APPLICABILITY_STATUSES = Object.freeze([
  'applicable',
  'applicable_equivalent',
  'artifact_gap',
  'unknown',
])

export const REVALIDATION_STATUSES = Object.freeze([
  'applicable',
  'applicable_equivalent',
  'unvalidated_change',
  'artifact_gap',
  'unknown',
])

export const COVERAGE_LAYERS = Object.freeze([
  'behavioral',
  'planExecution',
  'changedCode',
  'instrumentation',
])
