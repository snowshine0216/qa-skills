import { buildMetricRecord, withholdMetric } from './metric.mjs'
import { membership, uniqueSorted } from './outcomeMembership.mjs'

export { membership, uniqueSorted } from './outcomeMembership.mjs'
export { exposureMetric, metricContext, nDependentMetric, timeToFirstMetric } from './outcomeCore.mjs'

const provenShareFields = (context, numeratorIds, denominatorIds, missingness) => ({
  ...context,
  populationPolicy: 'confirmed-defect-families',
  attributionPolicy: 'global-unique',
  metricId: 'proven-introduction-share',
  unit: 'share',
  numerator: membership(numeratorIds),
  denominator: membership(denominatorIds),
  missingness,
})

function proofMissingness(missingness, unprovenIds) {
  if (unprovenIds.length === 0) return missingness
  const ids = uniqueSorted([...(missingness?.ids ?? []), ...unprovenIds])
  return { ids, count: ids.length, reason: 'not-cda-proof' }
}

export function provenShareMetric({
  customerFamilies, introducingIds, proofCoverage, isProven, context, missingness,
}) {
  const customerIds = customerFamilies.map((family) => family.familyId)
  const provenIds = customerFamilies
    .filter((family) => isProven(family, introducingIds))
    .map((family) => family.familyId)
  const unprovenIds = customerIds.filter((id) => !provenIds.includes(id))
  const fields = provenShareFields(context, provenIds, customerIds, proofMissingness(missingness, unprovenIds))
  if (customerIds.length === 0) return withholdMetric({ ...fields, reason: 'zero-customer-denominator' })
  if ((proofCoverage ?? 'selected-only') === 'selected-only') {
    return withholdMetric({ ...fields, reason: 'not-cda-proof', eligibility: 'not-evaluable' })
  }
  return buildMetricRecord({
    ...fields, status: 'computed', value: provenIds.length / customerIds.length,
    reason: null, eligibility: 'eligible',
  })
}

const unknownRoleMissingness = (missingness, unknownRoleIds) => {
  const ids = uniqueSorted([...(missingness?.ids ?? []), ...unknownRoleIds])
  return { ids, count: ids.length, reason: 'unknown-change-roles' }
}

export function reworkMetric({ changeIds, uncertified, unknownRoleIds = [], context, missingness }) {
  const ids = uniqueSorted(changeIds)
  if (uncertified) return buildMetricRecord({
    ...context, metricId: 'direct-rework', unit: 'change', numerator: membership(ids), denominator: null,
    missingness, status: 'uncertified', value: null, reason: 'defect-only-input', eligibility: 'not-evaluable',
  })
  if (unknownRoleIds.length > 0) return withholdMetric({
    ...context, metricId: 'direct-rework', unit: 'change', numerator: membership(ids), denominator: null,
    missingness: unknownRoleMissingness(missingness, unknownRoleIds), reason: 'unknown-change-roles',
    eligibility: 'not-evaluable',
  })
  return buildMetricRecord({
    ...context, metricId: 'direct-rework', unit: 'change', numerator: membership(ids), denominator: null,
    missingness, status: 'computed', value: ids.length, reason: null, eligibility: 'eligible',
  })
}
