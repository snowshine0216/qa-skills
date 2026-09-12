const ACCEPTED = new Set(['in-cohort', 'not-in-cohort'])

const keyOf = (row) => (typeof row?.key === 'string' && row.key !== '' ? row.key : null)

const featureOf = (stamp) => (
  typeof stamp?.introducedByFeature === 'string' && stamp.introducedByFeature !== ''
    ? stamp.introducedByFeature
    : null
)

function stampsByKey(introductions) {
  const list = Array.isArray(introductions) ? introductions : []
  return new Map(list.filter((row) => keyOf(row) != null).map((row) => [row.key, row]))
}

function linkedChangeIdsOf(stamp) {
  const featureKey = featureOf(stamp)
  if (stamp?.decision === 'in-cohort' && featureKey != null) return [featureKey]
  return []
}

function defectOf(stamp, featureKeys) {
  const linked = linkedChangeIdsOf(stamp)
  if (linked.length > 0) {
    return { linkedChangeId: linked[0], attribution: 'resolved' }
  }
  if (stamp?.decision === 'not-in-cohort') return {}
  return { couldBelongTo: [...featureKeys] }
}

function lineageDefects(lineage, featureKeys, customerKeys) {
  const inCohort = new Set(featureKeys)
  const customers = new Set(customerKeys)
  return (Array.isArray(lineage) ? lineage : [])
    .filter((row) => customers.has(row?.key))
    .filter((row) => (row.decision ?? 'accepted') === 'accepted')
    .filter((row) => row?.source?.kind === 'feature' && inCohort.has(row.source.id))
    .map((row) => ({ linkedChangeId: row.source.id, attribution: 'resolved' }))
}

export function introductionLabels({ customerDefects, introductions, featureKeys, lineage } = {}) {
  const stamps = stampsByKey(introductions)
  const keys = (Array.isArray(customerDefects) ? customerDefects : []).map(keyOf).filter(Boolean)
  const cohortKeys = Array.isArray(featureKeys) ? featureKeys : []
  return {
    defects: [
      ...keys.map((key) => defectOf(stamps.get(key), cohortKeys)),
      ...lineageDefects(lineage, cohortKeys, keys),
    ],
    outcomeSources: { complete: keys.every((key) => ACCEPTED.has(stamps.get(key)?.decision)) },
    linkedChangeIdsByKey: Object.fromEntries(
      keys.map((key) => [key, linkedChangeIdsOf(stamps.get(key))]),
    ),
  }
}
