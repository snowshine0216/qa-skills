import { buildMetricRecord } from './metric.mjs'

export const DESCRIPTIVE_WINDOWS = Object.freeze([30, 60, 90])

const MS_PER_DAY = 86400000

const uniqueSorted = (ids) => [...new Set(ids)].sort()

export function cohortAgeDays({ deliveredAt, asOf } = {}) {
  if (deliveredAt == null || asOf == null) return null
  const start = Date.parse(deliveredAt)
  const end = Date.parse(asOf)
  if (Number.isNaN(start) || Number.isNaN(end)) return null
  return Math.floor((end - start) / MS_PER_DAY)
}

const isResolvedAttribution = (attribution) =>
  attribution === 'resolved' || attribution === 'none'

function classifyUnit(unit, { windowDays, asOf, observedThroughKey }) {
  const age = cohortAgeDays({ deliveredAt: unit.deliveredAt, asOf })
  if (age == null) return 'unresolved'
  if (age < windowDays) return 'immature'
  const observedThrough = unit?.[observedThroughKey]
  if (observedThrough == null) return 'unresolved'
  const matureAt = Date.parse(unit.deliveredAt) + windowDays * MS_PER_DAY
  if (Number.isNaN(Date.parse(observedThrough)) || Date.parse(observedThrough) < matureAt) {
    return 'unresolved'
  }
  if (unit.outcomeSourcesComplete !== true) return 'unresolved'
  return isResolvedAttribution(unit.attribution) ? 'mature' : 'unresolved'
}

function copyForBucket(unit, bucket) {
  const copy = { ...unit }
  if (bucket !== 'mature' && copy.outcome === 'no-known-escape') {
    return { ...copy, outcome: bucket }
  }
  return copy
}

export function selectMatureMembers({
  units,
  windowDays,
  asOf,
  observedThroughKey = 'observedThrough',
} = {}) {
  const list = Array.isArray(units) ? units : []
  return list.reduce((buckets, unit) => {
    const bucket = classifyUnit(unit, { windowDays, asOf, observedThroughKey })
    return { ...buckets, [bucket]: [...buckets[bucket], copyForBucket(unit, bucket)] }
  }, { mature: [], immature: [], unresolved: [] })
}

function attributionOf(change) {
  if (change.attribution) return change.attribution
  if (change.outcome === 'escape' || change.knownCustomerEscape === true) return 'resolved'
  if (change.outcome === 'unresolved' || change.knownCustomerEscape === 'unresolved') {
    return 'unresolved'
  }
  return 'none'
}

function changeToUnit(change, census, asOf) {
  return {
    id: change.changeId,
    deliveredAt: change.deliveredAt,
    observedThrough: change.observedThrough
      ?? census.window?.asOf
      ?? (change.outcome != null ? asOf : null),
    outcomeSourcesComplete: change.outcomeSourcesComplete ?? census.status === 'certified',
    attribution: attributionOf(change),
    outcome: change.outcome,
  }
}

function volumeMetric({
  census, windowDays, asOf, allIds, unresolvedChangeIds, exclusions, uncertified,
}) {
  return buildMetricRecord({
    metricId: 'released-change-volume',
    snapshotId: census?.snapshotId ?? null,
    populationPolicy: 'released-change-census',
    cohortId: census?.cohortId ?? null,
    unit: 'change',
    numerator: { ids: uniqueSorted(allIds), count: allIds.length },
    denominator: null,
    exclusions: exclusions.map((row) => ({ ...row })),
    missingness: {
      ids: uniqueSorted(unresolvedChangeIds),
      count: unresolvedChangeIds.length,
      reason: unresolvedChangeIds.length > 0 ? 'unresolved' : null,
    },
    attributionPolicy: 'global-unique',
    timeAnchor: 'artifact-delivery',
    window: { days: windowDays, asOf, mature: true },
    sourceDigests: { ...(census?.sourceDigests ?? {}) },
    uncertaintyMethod: 'none-exact-census',
    eligibility: uncertified ? 'not-evaluable' : 'eligible',
    status: uncertified ? 'uncertified' : 'computed',
    value: uncertified ? null : allIds.length,
    reason: uncertified ? 'defect-only-input' : null,
  })
}

export function splitCensusForWindow({ census, windowDays, asOf } = {}) {
  const uncertified = census?.status === 'uncertified'
  const changes = Array.isArray(census?.changes) ? census.changes : []
  const exclusions = (census?.exclusions ?? []).map((row) => ({ ...row }))
  const units = uncertified ? [] : changes.map((change) => changeToUnit(change, census, asOf))
  const { mature, immature, unresolved } = selectMatureMembers({ units, windowDays, asOf })
  const matureChangeIds = uniqueSorted(mature.map((row) => row.id))
  const immatureChangeIds = uniqueSorted(immature.map((row) => row.id))
  const unresolvedChangeIds = uniqueSorted(unresolved.map((row) => row.id))
  const allIds = uniqueSorted(uncertified ? [] : changes.map((row) => row.changeId))
  return {
    nAll: allIds.length,
    n: matureChangeIds.length,
    matureChangeIds,
    immatureChangeIds,
    unresolvedChangeIds,
    exclusions,
    volumeMetric: volumeMetric({
      census,
      windowDays,
      asOf,
      allIds,
      unresolvedChangeIds,
      exclusions,
      uncertified,
    }),
  }
}
