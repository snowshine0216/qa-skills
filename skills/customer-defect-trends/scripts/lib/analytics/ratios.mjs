import { canonicalJson } from '../classification/digest.mjs'
import { buildMetricRecord } from './metric.mjs'

const uniqueSorted = (ids) => [...new Set(ids)].sort()

const asIds = (value) => (Array.isArray(value) ? uniqueSorted(value) : [])

const countOf = (value) => {
  if (Array.isArray(value)) return new Set(value).size
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return 0
}

const membership = (ids) => ({ ids: [...ids], count: ids.length })

const unsupportedEvidence = (eligibility) => eligibility?.status === 'unsupported'

const evidenceMissingness = (eligibility) => {
  const ids = asIds(eligibility?.missingIds)
  return {
    ids,
    count: ids.length,
    reason: eligibility?.reason ?? null,
  }
}

const metricState = (eligibility, available, unavailableReason) => (
  unsupportedEvidence(eligibility)
    ? { status: 'withheld', value: null, reason: eligibility.reason }
    : { status: available == null ? 'withheld' : 'computed', value: available, reason: available == null ? unavailableReason : null }
)

export function summarizeOverlap({ T, C, O } = {}) {
  const tCount = countOf(T)
  const cCount = countOf(C)
  const oCount = countOf(O)
  const unionCount = tCount + cCount - oCount
  return {
    tCount,
    cCount,
    oCount,
    unionCount,
    ratio: cCount > 0 ? tCount / cCount : null,
    escapeShare: unionCount > 0 ? cCount / unionCount : null,
    knownBeforeReleaseShare: cCount > 0 ? oCount / cCount : null,
    customerFirstShare: null,
  }
}

const BASE_FIELDS = {
  populationPolicy: 'confirmed-defect-families',
  attributionPolicy: 'global-unique',
  timeAnchor: 'artifact-delivery',
  uncertaintyMethod: 'none-exact-census',
  exclusions: [],
}

function familyMetric(fields) {
  const computed = fields.status === 'computed'
  return buildMetricRecord({
    ...BASE_FIELDS,
    snapshotId: fields.snapshotId,
    cohortId: fields.cohortId,
    sourceDigests: fields.sourceDigests,
    window: fields.window ?? null,
    metricId: fields.metricId,
    unit: fields.unit,
    numerator: membership(fields.numeratorIds),
    denominator: fields.denominatorIds == null ? null : membership(fields.denominatorIds),
    missingness: fields.missingness ?? { ids: [], count: 0, reason: null },
    eligibility: computed ? 'eligible' : 'not-evaluable',
    status: fields.status,
    value: fields.value,
    reason: fields.reason,
  })
}

const ratioMetric = (context, summary, tIds, cIds) => familyMetric({
  ...context,
  metricId: 'test-customer-defect-ratio',
  unit: 'ratio',
  numeratorIds: tIds,
  denominatorIds: cIds,
  ...metricState(context.ratioEligibility, summary.ratio, 'zero-customer-denominator'),
  ...(unsupportedEvidence(context.ratioEligibility)
    ? { missingness: evidenceMissingness(context.ratioEligibility) }
    : {}),
})

const escapeMetric = (context, summary, cIds, unionIds) => familyMetric({
  ...context,
  metricId: 'observed-escape-share',
  unit: 'share',
  numeratorIds: cIds,
  denominatorIds: unionIds,
  ...metricState(context.ratioEligibility, summary.escapeShare, 'empty-union'),
  ...(unsupportedEvidence(context.ratioEligibility)
    ? { missingness: evidenceMissingness(context.ratioEligibility) }
    : {}),
})

const knownBeforeMetric = (context, summary, oIds, cIds) => familyMetric({
  ...context,
  metricId: 'known-before-release-escape-share',
  unit: 'share',
  numeratorIds: oIds,
  denominatorIds: cIds,
  ...metricState(context.ratioEligibility, summary.knownBeforeReleaseShare, 'zero-customer-denominator'),
  ...(unsupportedEvidence(context.ratioEligibility)
    ? { missingness: evidenceMissingness(context.ratioEligibility) }
    : {}),
})

const deferredCustomerFirst = (context, unionIds) => familyMetric({
  ...context,
  metricId: 'customer-first-discovery-share',
  unit: 'share',
  numeratorIds: [],
  denominatorIds: null,
  status: 'deferred',
  value: null,
  reason: 'customer-first-discovery-deferred',
  missingness: {
    ids: unionIds,
    count: unionIds.length,
    reason: 'customer-first-discovery-deferred',
  },
})

const scopesCompatible = (tScope, cScope) => (
  tScope == null || cScope == null || canonicalJson(tScope) === canonicalJson(cScope)
)

const mixedScopeEligibility = (tScope, cScope, eligibility) => (
  scopesCompatible(tScope, cScope)
    ? eligibility
    : { status: 'unsupported', reason: 'incompatible-population-scope' }
)

export function buildRatioMetrics({
  T, C, O, snapshotId, cohortId, sourceDigests, window, eligibility, tScope, cScope,
} = {}) {
  const tIds = asIds(T)
  const cIds = asIds(C)
  const oIds = asIds(O)
  const unionIds = uniqueSorted([...tIds, ...cIds])
  const summary = summarizeOverlap({ T: tIds, C: cIds, O: oIds })
  const context = {
    snapshotId,
    cohortId,
    sourceDigests: { ...(sourceDigests ?? {}) },
    window,
    ratioEligibility: mixedScopeEligibility(tScope, cScope, eligibility),
  }
  return [
    ratioMetric(context, summary, tIds, cIds),
    escapeMetric(context, summary, cIds, unionIds),
    knownBeforeMetric(context, summary, oIds, cIds),
    deferredCustomerFirst(context, unionIds),
  ]
}
