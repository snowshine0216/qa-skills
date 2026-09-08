import { buildMetricRecord } from './metric.mjs'

const uniqueSorted = (ids) => [...new Set(ids)].sort()

const asIds = (value) => (Array.isArray(value) ? uniqueSorted(value) : [])

const countOf = (value) => {
  if (Array.isArray(value)) return new Set(value).size
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return 0
}

const membership = (ids) => ({ ids: [...ids], count: ids.length })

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
  status: summary.ratio == null ? 'withheld' : 'computed',
  value: summary.ratio,
  reason: summary.ratio == null ? 'zero-customer-denominator' : null,
})

const escapeMetric = (context, summary, cIds, unionIds) => familyMetric({
  ...context,
  metricId: 'observed-escape-share',
  unit: 'share',
  numeratorIds: cIds,
  denominatorIds: unionIds,
  status: summary.escapeShare == null ? 'withheld' : 'computed',
  value: summary.escapeShare,
  reason: summary.escapeShare == null ? 'empty-union' : null,
})

const knownBeforeMetric = (context, summary, oIds, cIds) => familyMetric({
  ...context,
  metricId: 'known-before-release-escape-share',
  unit: 'share',
  numeratorIds: oIds,
  denominatorIds: cIds,
  status: summary.knownBeforeReleaseShare == null ? 'withheld' : 'computed',
  value: summary.knownBeforeReleaseShare,
  reason: summary.knownBeforeReleaseShare == null ? 'zero-customer-denominator' : null,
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

export function buildRatioMetrics({ T, C, O, snapshotId, cohortId, sourceDigests, window } = {}) {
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
  }
  return [
    ratioMetric(context, summary, tIds, cIds),
    escapeMetric(context, summary, cIds, unionIds),
    knownBeforeMetric(context, summary, oIds, cIds),
    deferredCustomerFirst(context, unionIds),
  ]
}
