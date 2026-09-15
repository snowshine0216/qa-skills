export const SCHEMA_VERSION = 'customer-defect-trends-evidence-lookup/v1'

export const LOOKUP_SCHEMA_V2 = 'customer-defect-trends-evidence-lookup/v2'

export const TEST_EVIDENCE_SCHEMA = 'customer-defect-trends-test-evidence/v1'

export const SOURCE_POLICY_VERSION = 'customer-defect-trends-evidence-source/v1'

export const HISTORICAL_SOURCE_SCHEMA_VERSION = 'customer-defect-trends-historical-source/v1'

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

function assertLimit(name, value) {
  if (!Number.isInteger(value) || value < 0) throw new Error(`invalid ${name}`)
  return value
}

export function plannerBudget(limits = {}) {
  const maxRuns = limits.maxRuns ?? DEFAULT_LIMITS.maxRuns
  const maxContentReads = limits.maxContentReads ?? maxRuns
  return {
    maxRuns: assertLimit('maxRuns', maxRuns),
    maxContentReads: assertLimit('maxContentReads', maxContentReads),
  }
}

export function remainingPlannerLimits(limits, used) {
  return {
    maxRuns: Math.max(0, limits.maxRuns - (used.runReads ?? 0)),
    maxContentReads: Math.max(0, (limits.maxContentReads ?? limits.maxRuns) - (used.contentReads ?? 0)),
  }
}

export function mergePlannerFold(current, next) {
  return {
    candidates: [...current.candidates, ...next.candidates],
    listingRows: current.listingRows + (next.scope?.listingRows ?? 0),
    contentReads: current.contentReads + (next.scope?.contentReads ?? 0),
    runReads: current.runReads + (next.scope?.runReads ?? 0),
    inspectedLocators: [...current.inspectedLocators, ...(next.scope?.inspectedLocators ?? [])],
    skippedLocators: [...current.skippedLocators, ...(next.scope?.skippedLocators ?? [])],
    completenesses: [...current.completenesses, next.completeness],
  }
}

export function limitsFrom(budget = {}) {
  const maxKeys = budget.maxKeys ?? DEFAULT_LIMITS.maxKeys
  const maxRuns = budget.maxRuns ?? DEFAULT_LIMITS.maxRuns
  const maxFolders = budget.maxFolders ?? DEFAULT_LIMITS.maxFolders
  const maxContentReads = budget.maxContentReads ?? maxRuns
  return {
    maxKeys: assertLimit('maxKeys', maxKeys),
    maxRuns: assertLimit('maxRuns', maxRuns),
    maxFolders: assertLimit('maxFolders', maxFolders),
    maxContentReads: assertLimit('maxContentReads', maxContentReads),
  }
}
