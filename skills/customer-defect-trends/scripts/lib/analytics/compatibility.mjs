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

const isCurrentMissingness = (missingness) => (
  missingness != null
  && Array.isArray(missingness.ids)
  && Number.isFinite(missingness.count)
  && typeof missingness.reason !== 'undefined'
)

const hasCurrentCertification = (metric) => (
  metric?.definitionVersion === METRIC_DEFINITION_VERSION
  &&
  metric?.eligibility != null
  && isCurrentMissingness(metric.missingness)
)

const hasCurrentProjectionCertification = (metric) => (
  metric?.definitionVersion === METRIC_DEFINITION_VERSION
)

const sanitizeMetric = (metric) => {
  if (!LEGACY_OUTCOME_METRICS.has(metric?.metricId) || hasCurrentCertification(metric)) return metric
  return {
    ...metric,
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
