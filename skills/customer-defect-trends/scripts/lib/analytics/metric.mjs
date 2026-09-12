import { digestOf } from '../delivery/digest.mjs'
import {
  ANALYTICS_SCHEMA_VERSION,
  CALCULATION_VERSION,
  METRIC_DEFINITION_VERSION,
} from './schema.mjs'

const RATE_UNITS = new Set(['ratio', 'share', 'per-100-changes', 'exposure-rate'])
const RATE_ID_MARKERS = ['ratio', 'share', 'rate', 'coverage', 'yield', 'completeness']

const copyIds = (ids) => (Array.isArray(ids) ? [...ids] : ids)

const uniqueSorted = (ids) => [...new Set(ids)].sort()

const copyMembership = (part) => {
  if (part == null) return null
  return { ...part, ids: copyIds(part.ids) }
}

const copyMissingness = (missingness) => {
  if (!missingness) return { ids: [], count: 0, reason: null }
  return { ...missingness, ids: copyIds(missingness.ids) ?? [] }
}

const isEmptyDenominator = (denominator) => {
  if (denominator == null) return true
  if (Number.isFinite(denominator.quantity)) return false
  if (Array.isArray(denominator.ids) && denominator.ids.length === 0) return true
  if (denominator.count === 0) return true
  return denominator.ids == null
    && denominator.count == null
    && denominator.membershipDigest == null
    && denominator.quantity == null
}

const isRateMetric = (fields) => {
  if (RATE_UNITS.has(fields.unit)) return true
  const id = String(fields.metricId ?? '')
  return RATE_ID_MARKERS.some((marker) => id.includes(marker))
}

const shouldWithholdRate = (fields) => {
  if (fields.status === 'deferred' || fields.status === 'uncertified') return false
  return isRateMetric(fields) && isEmptyDenominator(fields.denominator)
}

export function buildMetricRecord(fields = {}) {
  const withheld = shouldWithholdRate(fields)
  const status = withheld ? 'withheld' : (fields.status ?? 'computed')
  const value = withheld ? null : (fields.value ?? null)
  const reason = withheld ? (fields.reason ?? 'no-denominator') : (fields.reason ?? null)
  return {
    schemaVersion: ANALYTICS_SCHEMA_VERSION,
    metricId: fields.metricId ?? null,
    definitionVersion: METRIC_DEFINITION_VERSION,
    calculationVersion: CALCULATION_VERSION,
    acquisitionReason: fields.acquisitionReason ?? null,
    measurementKind: fields.measurementKind ?? null,
    bundleRevision: fields.bundleRevision ?? null,
    dimensions: fields.dimensions ? { ...fields.dimensions } : null,
    snapshotId: fields.snapshotId ?? null,
    populationPolicy: fields.populationPolicy ?? null,
    cohortId: fields.cohortId ?? null,
    unit: fields.unit ?? null,
    numerator: copyMembership(fields.numerator) ?? { ids: [], count: 0 },
    denominator: copyMembership(fields.denominator),
    exclusions: (fields.exclusions ?? []).map((row) => ({ ...row })),
    missingness: copyMissingness(fields.missingness),
    attributionPolicy: fields.attributionPolicy ?? null,
    timeAnchor: fields.timeAnchor ?? null,
    window: fields.window ? { ...fields.window } : null,
    sourceDigests: { ...(fields.sourceDigests ?? {}) },
    uncertaintyMethod: fields.uncertaintyMethod ?? 'none-exact-census',
    eligibility: fields.eligibility ?? (status === 'computed' ? 'eligible' : 'not-evaluable'),
    status,
    value,
    reason,
  }
}

export function withholdMetric({ metricId, reason, ...context } = {}) {
  return buildMetricRecord({
    ...context,
    metricId,
    reason,
    status: 'withheld',
    value: null,
  })
}

export function membershipRef(ids, { snapshotId, metricId } = {}) {
  const sorted = uniqueSorted(ids ?? [])
  return {
    path: `analytics/memberships/${metricId}.json`,
    count: sorted.length,
    membershipDigest: digestOf(sorted),
  }
}
