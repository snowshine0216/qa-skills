export const SCHEMA_VERSION = 'customer-defect-trends-evidence-lookup/v1'

export const SOURCE_POLICY_VERSION = 'customer-defect-trends-evidence-source/v1'

export const SOURCE_KINDS = Object.freeze([
  'portal',
  'planner',
  'confluence',
  'xmind',
  'execution',
  'jira-link',
])

export const COMPLETENESS_STATUSES = Object.freeze([
  'complete',
  'truncated',
  'unknown',
  'unavailable',
])

export const CAP_REASONS = Object.freeze([
  'client-row-cap',
  'permission',
  'conversion-failed',
  'retention-expired',
])

export const APPLICABILITY_STATUSES = Object.freeze([
  'applicable',
  'not-applicable',
  'unknown',
])

export const COVERAGE_STATUSES = Object.freeze([
  'supported',
  'partial',
  'unknown',
  'unavailable',
])

export const EVIDENCE_STATUSES = Object.freeze([
  'supported',
  'partial',
  'unknown',
  'unavailable',
  'contradicted',
])

export const SEARCH_SCOPES = Object.freeze([
  'exact-key',
  'predecessor',
  'shared-suite',
  'exhausted',
])

export const DEFAULT_LIMITS = Object.freeze({
  maxKeys: 20,
  maxRuns: 50,
  maxFolders: 48,
})
