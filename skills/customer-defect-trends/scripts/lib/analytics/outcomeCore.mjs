import { buildMetricRecord, withholdMetric } from './metric.mjs'
import { membership, uniqueSorted } from './outcomeMembership.mjs'

const BASE = {
  populationPolicy: 'released-change-census', attributionPolicy: 'linked-to-N',
  timeAnchor: 'artifact-delivery', uncertaintyMethod: 'none-exact-census', exclusions: [],
}

const hasExposure = (exposure) => (
  Number.isFinite(exposure?.quantity) && exposure.quantity > 0
  && typeof exposure.unit === 'string' && exposure.unit.length > 0
)

const median = (values) => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

export function metricContext(input, window) {
  return {
    ...BASE, snapshotId: input.snapshotId ?? input.census?.snapshotId ?? null,
    cohortId: input.cohortId ?? input.census?.cohortId ?? null,
    sourceDigests: { ...(input.sourceDigests ?? input.census?.sourceDigests ?? {}) }, window,
  }
}

export function nDependentMetric({ uncertified, nIds, numeratorIds, value, metricId, unit, context, missingness }) {
  if (uncertified) return buildMetricRecord({
    ...context, metricId, unit, numerator: membership([]), denominator: null, missingness,
    status: 'uncertified', value: null, reason: 'defect-only-input', eligibility: 'not-evaluable',
  })
  if (nIds.length === 0) return withholdMetric({
    ...context, metricId, unit, numerator: membership(numeratorIds), denominator: membership([]),
    missingness, reason: 'no-denominator',
  })
  return buildMetricRecord({
    ...context, metricId, unit, numerator: membership(numeratorIds), denominator: membership(nIds),
    missingness, status: 'computed', value, reason: null, eligibility: 'eligible',
  })
}

export function exposureMetric({ exposure, cNIds, occurrenceCount, uncertified, context, missingness }) {
  if (!hasExposure(exposure)) return withholdMetric({
    ...context, metricId: 'exposure-normalized-incident-rate', unit: 'exposure-rate',
    numerator: membership(cNIds), denominator: null, missingness, reason: 'unknown-exposure',
  })
  if (uncertified) return nDependentMetric({
    uncertified: true, nIds: [], numeratorIds: [], metricId: 'exposure-normalized-incident-rate',
    unit: 'exposure-rate', context, missingness,
  })
  return buildMetricRecord({
    ...context, metricId: 'exposure-normalized-incident-rate', unit: 'exposure-rate',
    numerator: { ids: uniqueSorted(cNIds), count: occurrenceCount },
    denominator: { quantity: exposure.quantity, unit: exposure.unit }, missingness,
    status: 'computed', value: occurrenceCount / exposure.quantity, reason: null, eligibility: 'eligible',
  })
}

export function timeToFirstMetric({ eventDays, context, missingness }) {
  const eventIds = uniqueSorted([...eventDays.keys()])
  if (eventIds.length === 0) return withholdMetric({
    ...context, metricId: 'time-to-first-observed-customer-escape', unit: 'days',
    numerator: membership([]), denominator: null, missingness, reason: 'no-eligible-events',
  })
  return buildMetricRecord({
    ...context, metricId: 'time-to-first-observed-customer-escape', unit: 'days',
    numerator: membership(eventIds), denominator: membership(eventIds), missingness,
    status: 'computed', value: median([...eventDays.values()]), reason: null, eligibility: 'eligible',
  })
}
