import { membershipRef, withholdMetric } from './metric.mjs'
import { METRIC_IDS } from './schema.mjs'

const LARGE_MEMBERSHIP = 16

const GAP_REASONS = Object.freeze({
  'delivered-code-churn': 'missing-churn-input',
  'relative-delivered-churn': 'missing-predecessor-loc',
  'development-activity-churn': 'undefined-until-diffs',
  'change-spread': 'undefined-until-diffs',
  'late-change-share': 'undefined-until-diffs',
  'repeated-modification-share': 'undefined-until-diffs',
  'behavioral-plan-coverage': 'no-requirement-inventory',
  'applicable-execution-coverage': 'no-requirement-inventory',
  'applicable-pass-coverage': 'no-requirement-inventory',
  'changed-code-coverage': 'missing-instrumentation',
  'change-revalidation-completeness': 'no-denominator',
  'confirmed-test-detection-yield': 'missing-execution-input',
  'test-infrastructure-failure-share': 'missing-execution-input',
})

const SHARE_MARKERS = Object.freeze(['share', 'coverage', 'yield', 'completeness'])

const gapUnit = (metricId) => {
  if (metricId === 'relative-delivered-churn') return 'ratio'
  if (String(metricId).endsWith('-churn')) return 'loc'
  return SHARE_MARKERS.some((marker) => String(metricId).includes(marker)) ? 'share' : null
}

function sameCanonical(left, right) {
  return left.status === right.status
    && Object.is(left.value, right.value)
    && (left.reason ?? null) === (right.reason ?? null)
}

function indexCanonicalMetrics(metrics) {
  return (metrics ?? []).reduce((state, metric) => {
    if (!metric?.metricId) return state
    const current = state.byId.get(metric.metricId)
    if (current == null) {
      return { byId: new Map(state.byId).set(metric.metricId, metric), conflicts: state.conflicts }
    }
    if (sameCanonical(current, metric)) return state
    return { byId: state.byId, conflicts: new Set(state.conflicts).add(metric.metricId) }
  }, { byId: new Map(), conflicts: new Set() })
}

const gapRecord = (metricId, context) => withholdMetric({
  ...context,
  metricId,
  unit: gapUnit(metricId),
  reason: GAP_REASONS[metricId] ?? 'no-denominator',
})

const conflictRecord = (metricId, context) => withholdMetric({
  ...context,
  metricId,
  unit: gapUnit(metricId),
  reason: 'duplicate-canonical-metric',
})

export function completeMetricSet(metrics, context = {}) {
  const indexed = indexCanonicalMetrics(metrics)
  return METRIC_IDS.map((metricId) => {
    if (indexed.conflicts.has(metricId)) return conflictRecord(metricId, context)
    return indexed.byId.get(metricId) ?? gapRecord(metricId, context)
  })
}

const idsOf = (part) => (Array.isArray(part?.ids) ? part.ids : null)

export function placeholderCensus(snapshotId, sourceDigests) {
  return {
    snapshotId,
    status: 'uncertified',
    reason: 'analytics-input-absent',
    sourceDigests: { ...(sourceDigests ?? {}) },
    changes: [],
    exclusions: [],
    membership: {
      nAll: 0,
      nWithoutFeatureTicket: 0,
      nEscape: 0,
      nNoKnownEscape: 0,
      nUnresolved: 0,
      nImmature: 0,
      nExcludedCarriedForward: 0,
    },
  }
}

export function stampMetric(metric, { snapshotId, sourceDigests, censusAbsent } = {}) {
  const censusBound = censusAbsent === true
    && (metric.reason === 'defect-only-input' || metric.status === 'uncertified')
  return {
    ...metric,
    snapshotId,
    sourceDigests: { ...(metric.sourceDigests ?? {}), ...(sourceDigests ?? {}) },
    reason: censusBound ? 'analytics-input-absent' : metric.reason,
  }
}

const toRef = (part, metricId) => ({
  ...membershipRef(part.ids, { metricId }),
  count: part.count ?? part.ids.length,
})

const packMetric = (metric) => {
  const numeratorIds = idsOf(metric.numerator)
  const denominatorIds = idsOf(metric.denominator)
  if ((numeratorIds?.length ?? 0) <= LARGE_MEMBERSHIP && (denominatorIds?.length ?? 0) <= LARGE_MEMBERSHIP) {
    return { metric, membership: null }
  }
  return {
    metric: {
      ...metric,
      numerator: numeratorIds ? toRef(metric.numerator, metric.metricId) : metric.numerator,
      denominator: denominatorIds ? toRef(metric.denominator, metric.metricId) : metric.denominator,
    },
    membership: {
      numeratorIds: numeratorIds ? [...numeratorIds] : [],
      denominatorIds: denominatorIds ? [...denominatorIds] : [],
    },
  }
}

export function extractMemberships(metrics) {
  return (metrics ?? []).reduce((state, metric) => {
    const packed = packMetric(metric)
    if (!packed.membership) {
      return { metrics: [...state.metrics, packed.metric], memberships: state.memberships }
    }
    return {
      metrics: [...state.metrics, packed.metric],
      memberships: { ...state.memberships, [metric.metricId]: packed.membership },
    }
  }, { metrics: [], memberships: {} })
}
