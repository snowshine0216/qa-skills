import { membershipRef } from './metric.mjs'

const LARGE_MEMBERSHIP = 16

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
