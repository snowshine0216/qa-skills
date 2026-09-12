import { partitionFamilies } from './families.mjs'
import { cohortAgeDays, splitCensusForWindow } from './cohorts.mjs'
import {
  exposureMetric,
  membership,
  metricContext,
  nDependentMetric,
  provenShareMetric,
  reworkMetric,
  timeToFirstMetric,
  uniqueSorted,
} from './outcomeRecords.mjs'
import { withholdMetric } from './metric.mjs'

const isRework = (change) =>
  change.category === 'repair'
  || change.role === 'repair'
  || change.reopen === true
  || change.incompleteFix === true
  || change.emergencyBackport === true

const isOutcomeEligible = (change) => (
  !isRework(change) && (change.outcome === 'escape' || change.role !== 'unknown')
)

const isProven = (family, introducingIds) => {
  const proof = family.cdaProof
  if (proof?.status === 'proven' && proof?.claim === 'introduction') return true
  return (family.linkedChangeIds ?? []).some((id) => introducingIds.has(id))
}

function scopedCustomerFamilies(families, cutoffAt) {
  const list = Array.isArray(families) ? families : []
  const allowed = new Set(partitionFamilies(list, { cutoffAt }).C)
  return list.filter((family) => allowed.has(family.familyId))
}

function escapeChangeIds(changes, customerFamilies, nSet) {
  const fromCensus = changes
    .filter((row) => nSet.has(row.changeId) && row.outcome === 'escape')
    .map((row) => row.changeId)
  const fromFamilies = customerFamilies.flatMap((family) =>
    (family.linkedChangeIds ?? []).filter((id) => nSet.has(id)))
  return uniqueSorted([...fromCensus, ...fromFamilies])
}

function firstEscapeDays(changes, customerFamilies, nSet) {
  const byId = new Map(changes.map((row) => [row.changeId, row]))
  return customerFamilies.reduce((firstDays, family) => {
    const detectedAt = family.channels?.customer?.firstDetectedAt
    return (family.linkedChangeIds ?? []).reduce((daysByChange, changeId) => {
      if (!nSet.has(changeId)) return daysByChange
      const days = cohortAgeDays({
        deliveredAt: byId.get(changeId)?.deliveredAt,
        asOf: detectedAt,
      })
      if (days == null || days < 0) return daysByChange
      const current = daysByChange.get(changeId)
      if (current != null && current <= days) return daysByChange
      return new Map(daysByChange).set(changeId, days)
    }, firstDays)
  }, new Map())
}

function outcomeScope(input) {
  const asOf = input.asOf ?? input.window?.asOf
  const windowDays = input.windowDays ?? input.window?.days
  const window = input.window ?? { days: windowDays, asOf, mature: true }
  const census = input.census ?? {}
  const changes = Array.isArray(census.changes) ? census.changes : []
  const split = splitCensusForWindow({ census, windowDays, asOf })
  const changesById = new Map(changes.map((change) => [change.changeId, change]))
  const excludedOutcomeIds = split.matureChangeIds.filter((changeId) =>
    !isOutcomeEligible(changesById.get(changeId)))
  const nSet = new Set(split.matureChangeIds.filter((changeId) => !excludedOutcomeIds.includes(changeId)))
  const unresolvedOutcomeIds = uniqueSorted([
    ...split.unresolvedChangeIds,
    ...excludedOutcomeIds,
  ])
  const customerFamilies = scopedCustomerFamilies(input.families, asOf)
  const cNIds = customerFamilies
    .filter((family) => (family.linkedChangeIds ?? []).some((id) => nSet.has(id)))
    .map((family) => family.familyId)
  return {
    input, asOf, window, census, changes, split, nSet, customerFamilies, cNIds, unresolvedOutcomeIds,
  }
}

function sharedFields(input, { window, census, unresolvedOutcomeIds }) {
  return {
    uncertified: census.status === 'uncertified',
    context: metricContext(input, window),
    missingness: {
      ids: unresolvedOutcomeIds,
      count: unresolvedOutcomeIds.length,
      reason: unresolvedOutcomeIds.length > 0 ? 'unresolved' : null,
    },
  }
}

function observedEscapeMetric({ shared, nIds, escapeIds, unresolvedIds }) {
  if (unresolvedIds.length > 0) {
    return withholdMetric({
      ...shared,
      metricId: 'changes-with-observed-escapes',
      unit: 'share',
      numerator: membership(escapeIds),
      denominator: membership(nIds),
      reason: 'unresolved-outcomes',
    })
  }
  return nDependentMetric({
    ...shared,
    nIds,
    numeratorIds: escapeIds,
    value: nIds.length === 0 ? null : escapeIds.length / nIds.length,
    metricId: 'changes-with-observed-escapes',
    unit: 'share',
  })
}

function burdenMetric({ shared, nIds, customerIds, unresolvedIds }) {
  if (unresolvedIds.length > 0) {
    return withholdMetric({
      ...shared,
      metricId: 'customer-defect-burden-per-100-changes',
      unit: 'per-100-changes',
      numerator: membership(customerIds),
      denominator: membership(nIds),
      reason: 'unresolved-outcomes',
    })
  }
  return nDependentMetric({
    ...shared,
    nIds,
    numeratorIds: customerIds,
    value: nIds.length === 0 ? null : 100 * customerIds.length / nIds.length,
    metricId: 'customer-defect-burden-per-100-changes',
    unit: 'per-100-changes',
  })
}

export function buildOutcomeMetrics(input = {}) {
  const scope = outcomeScope(input)
  const { changes, nSet, customerFamilies, cNIds, unresolvedOutcomeIds } = scope
  const nIds = uniqueSorted([...nSet])
  const shared = sharedFields(input, scope)
  const escapeIds = escapeChangeIds(changes, customerFamilies, nSet)
  const unknownRoleIds = changes
    .filter((row) => row.role == null || row.role === 'unknown')
    .map((row) => row.changeId)
  const introducingIds = new Set(
    changes.filter((row) => row.role === 'introducing').map((row) => row.changeId),
  )
  const occurrenceCount = Number.isFinite(input.exposure?.occurrences)
    ? input.exposure.occurrences
    : cNIds.length
  return [
    observedEscapeMetric({
      shared,
      nIds,
      escapeIds,
      unresolvedIds: unresolvedOutcomeIds,
    }),
    burdenMetric({ shared, nIds, customerIds: cNIds, unresolvedIds: unresolvedOutcomeIds }),
    exposureMetric({ ...shared, exposure: input.exposure, cNIds, occurrenceCount }),
    timeToFirstMetric({
      ...shared,
      eventDays: firstEscapeDays(changes, customerFamilies, nSet),
    }),
    provenShareMetric({
      ...shared,
      customerFamilies,
      introducingIds,
      proofCoverage: input.proofCoverage,
      isProven,
    }),
    reworkMetric({
      ...shared,
      changeIds: changes.filter(isRework).map((row) => row.changeId),
      unknownRoleIds,
    }),
  ]
}
