const LEGACY_OUTCOME_METRICS = new Set([
  'changes-with-observed-escapes',
  'observed-escape-share',
  'known-before-release-escape-share',
  'customer-defect-burden-per-100-changes',
  'direct-rework',
  'time-to-first-observed-customer-escape',
])

import { METRIC_DEFINITION_VERSION } from './schema.mjs'

const MISSING_LEGACY_CERTIFICATION = 'legacy-certification-metadata-missing'
const DEFERRED_METRIC = 'customer-first-discovery-share'
const CERTIFIED_DEFINITIONS = new Set([
  'customer-defect-trends-metric/v2',
  METRIC_DEFINITION_VERSION,
])

export function unknownReadiness(reason = 'legacy-metadata-missing') {
  return {
    status: 'not-attempted',
    reason,
    reasons: [reason],
    receiptIds: [],
    mappingVersion: null,
    nextAction: null,
    limiting: [],
  }
}

const deferredReadiness = (readiness) => ({
  ...readiness,
  status: 'deferred',
  reason: 'customer-first-discovery-deferred',
})

export function readinessForMetric(metric, readiness) {
  const base = metric?.readiness ?? readiness ?? unknownReadiness()
  if (metric?.metricId === DEFERRED_METRIC) return deferredReadiness(base)
  return base
}

export function stampMetricDelivery(metric, { readiness, scopeDigest, sourceIds } = {}) {
  return {
    ...metric,
    readiness: readinessForMetric(metric, readiness),
    scopeDigest: metric.scopeDigest ?? scopeDigest ?? null,
    sourceIds: metric.sourceIds ?? [...(sourceIds ?? [])],
  }
}

const isCurrentMissingness = (missingness) => (
  missingness != null
  && Array.isArray(missingness.ids)
  && Number.isFinite(missingness.count)
  && typeof missingness.reason !== 'undefined'
)

const hasCertifiedNumericDefinition = (metric) => (
  CERTIFIED_DEFINITIONS.has(metric?.definitionVersion)
  && metric?.eligibility != null
  && isCurrentMissingness(metric.missingness)
)

const hasCurrentProjectionCertification = (metric) => CERTIFIED_DEFINITIONS.has(metric?.definitionVersion)

const sanitizeMetric = (metric) => {
  const stamped = stampMetricDelivery(metric, { readiness: metric?.readiness ?? unknownReadiness() })
  if (!LEGACY_OUTCOME_METRICS.has(metric?.metricId) || hasCertifiedNumericDefinition(metric)) return stamped
  return {
    ...stamped,
    status: 'withheld',
    value: null,
    reason: MISSING_LEGACY_CERTIFICATION,
    eligibility: 'not-evaluable',
  }
}

export const sanitizeLegacyMetrics = (metrics) => (
  Array.isArray(metrics) ? metrics.map(sanitizeMetric) : metrics
)

export const sanitizeAnalyticsBundle = (bundle = {}) => ({
  ...bundle,
  metrics: sanitizeLegacyMetrics(bundle.metrics),
})

export const sanitizeManagerProjection = (projection) => {
  if (projection == null || projection.analytics == null) return projection
  return {
    ...projection,
    analytics: {
      ...projection.analytics,
      metrics: Array.isArray(projection.analytics.metrics)
        ? projection.analytics.metrics.map((metric) => (
          hasCurrentProjectionCertification(metric) ? metric : sanitizeMetric(metric)
        ))
        : projection.analytics.metrics,
    },
  }
}
