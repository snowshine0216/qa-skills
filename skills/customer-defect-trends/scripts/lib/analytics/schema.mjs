export const ANALYTICS_SCHEMA_VERSION = 'customer-defect-trends-analytics/v1'
export const METRIC_DEFINITION_VERSION = 'customer-defect-trends-metric/v3'
export const CALCULATION_VERSION = 'customer-defect-trends-calculation/v2'
export const FAMILY_SCHEMA_VERSION = 'customer-defect-trends-defect-family/v1'
export const MATRIX_SCHEMA_VERSION = 'customer-defect-trends-validation-matrix/v1'

export const METRIC_IDS = Object.freeze([
  'released-change-volume',
  'delivered-code-churn',
  'development-activity-churn',
  'relative-delivered-churn',
  'change-spread',
  'late-change-share',
  'repeated-modification-share',
  'behavioral-plan-coverage',
  'applicable-execution-coverage',
  'applicable-pass-coverage',
  'changed-code-coverage',
  'change-revalidation-completeness',
  'confirmed-test-detection-yield',
  'test-infrastructure-failure-share',
  'test-customer-defect-ratio',
  'observed-escape-share',
  'customer-first-discovery-share',
  'known-before-release-escape-share',
  'changes-with-observed-escapes',
  'customer-defect-burden-per-100-changes',
  'exposure-normalized-incident-rate',
  'time-to-first-observed-customer-escape',
  'proven-introduction-share',
  'direct-rework',
])

export const METRIC_STATUSES = Object.freeze([
  'computed',
  'withheld',
  'not-estimable',
  'deferred',
  'uncertified',
])
