export const MIGRATION_SCHEMA_VERSION = 'customer-defect-trends-migration/v1'
export const MIGRATION_EVENT_SCHEMA_VERSION = 'customer-defect-trends-migration-event/v1'
export const SHADOW_REPORT_SCHEMA_VERSION = 'customer-defect-trends-shadow-report/v1'

export const LEGACY_PROVENANCE = Object.freeze([
  'legacy-accepted',
  'legacy-draft',
  'unknown-origin',
])

export const DIFF_AXES = Object.freeze([
  'population',
  'calendar',
  'timing',
  'classification',
  'source-completeness',
])

export const CHANGE_ATTRIBUTION = Object.freeze([
  'source-update',
  'parser-change',
  'policy-change',
  'rubric-change',
  'membership-change',
])

export const MIGRATION_ACTIONS = Object.freeze([
  'shadow',
  'cutover',
  'rollback',
])
