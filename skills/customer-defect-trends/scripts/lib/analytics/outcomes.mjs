import { partitionFamilies } from './families.mjs'
import { cohortAgeDays, splitCensusForWindow } from './cohorts.mjs'
import {
  exposureMetric,
  metricContext,
  nDependentMetric,
  provenShareMetric,
  reworkMetric,
  timeToFirstMetric,
  uniqueSorted,
} from './outcomeRecords.mjs'

const isRework = (change) =>
  change.category === 'repair'
  || change.role === 'repair'
  || change.reopen === true
  || change.incompleteFix === true
  || change.emergencyBackport === true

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
  const nSet = new Set(split.matureChangeIds)
  const customerFamilies = scopedCustomerFamilies(input.families, asOf)
  const cNIds = customerFamilies
    .filter((family) => (family.linkedChangeIds ?? []).some((id) => nSet.has(id)))
    .map((family) => family.familyId)
  return { input, asOf, window, census, changes, split, nSet, customerFamilies, cNIds }
}

function sharedFields(input, { window, census, split }) {
  return {
    uncertified: census.status === 'uncertified',
    context: metricContext(input, window),
    missingness: {
      ids: split.unresolvedChangeIds,
      count: split.unresolvedChangeIds.length,
      reason: split.unresolvedChangeIds.length > 0 ? 'unresolved' : null,
    },
  }
}

export function buildOutcomeMetrics(input = {}) {
  const scope = outcomeScope(input)
  const { changes, split, nSet, customerFamilies, cNIds } = scope
  const nIds = split.matureChangeIds
  const shared = sharedFields(input, scope)
  const escapeIds = escapeChangeIds(changes, customerFamilies, nSet)
  const introducingIds = new Set(
    changes.filter((row) => row.role === 'introducing').map((row) => row.changeId),
  )
  const occurrenceCount = Number.isFinite(input.exposure?.occurrences)
    ? input.exposure.occurrences
    : cNIds.length
  return [
    nDependentMetric({
      ...shared,
      nIds,
      numeratorIds: escapeIds,
      value: nIds.length === 0 ? null : escapeIds.length / nIds.length,
      metricId: 'changes-with-observed-escapes',
      unit: 'share',
    }),
    nDependentMetric({
      ...shared,
      nIds,
      numeratorIds: cNIds,
      value: nIds.length === 0 ? null : 100 * cNIds.length / nIds.length,
      metricId: 'customer-defect-burden-per-100-changes',
      unit: 'per-100-changes',
    }),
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
    }),
  ]
}
