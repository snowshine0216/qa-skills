import { buildMetricRecord, withholdMetric } from '../analytics/metric.mjs'

const revisionsOf = (value) => {
  if (Array.isArray(value?.revisions)) return [...value.revisions]
  if (value?.sourceRevision) return [value.sourceRevision]
  if (value?.revision) return [value.revision]
  return []
}

const revisionOf = (change) =>
  change?.revision ?? change?.sourceRevision ?? change?.containedRevision ?? null

const ancestrySet = (ancestry) => new Set(ancestry?.revisionsBeforeCutoff ?? [])

export function deliveredIdentityDiff({ predecessor, delivered } = {}) {
  const pred = revisionsOf(predecessor)
  const next = revisionsOf(delivered)
  const predSet = new Set(pred)
  const nextSet = new Set(next)
  return {
    addedRevisions: next.filter((rev) => !predSet.has(rev)),
    removedRevisions: pred.filter((rev) => !nextSet.has(rev)),
    unchanged: pred.filter((rev) => nextSet.has(rev)),
    digestChanged: (predecessor?.digest ?? null) !== (delivered?.digest ?? null),
  }
}

export function lateChanges({ changes, ancestry } = {}) {
  const before = ancestrySet(ancestry)
  return (Array.isArray(changes) ? changes : [])
    .filter((change) => {
      const revision = revisionOf(change)
      return revision != null && !before.has(revision)
    })
    .map((change) => ({ ...change }))
}

const sortedIds = (rows) => rows.map((row) => row.changeId).sort()

function ancestryComplete(ancestry, validationCutoff) {
  return Array.isArray(ancestry?.revisionsBeforeCutoff) && validationCutoff != null && String(validationCutoff).length > 0
}

function lateShareContext({ snapshotId, sourceDigests, cohortId, missingIds }) {
  return {
    snapshotId,
    cohortId,
    sourceDigests: { ...(sourceDigests ?? {}) },
    populationPolicy: 'released-change-census',
    attributionPolicy: 'global-unique',
    timeAnchor: 'artifact-delivery',
    unit: 'share',
    metricId: 'late-change-share',
    missingness: {
      ids: missingIds,
      count: missingIds.length,
      reason: missingIds.length ? 'absent-revision' : null,
    },
  }
}

export function measureLateChangeShare({
  changes,
  validationCutoff,
  ancestry,
  snapshotId,
  sourceDigests,
  cohortId,
} = {}) {
  const list = Array.isArray(changes) ? changes : []
  const eligible = list.filter((change) => revisionOf(change) != null)
  const missingIds = sortedIds(list.filter((change) => revisionOf(change) == null))
  const context = lateShareContext({ snapshotId, sourceDigests, cohortId, missingIds })
  if (!ancestryComplete(ancestry, validationCutoff)) {
    return withholdMetric({
      ...context,
      reason: 'missing-ancestry',
      numerator: { ids: [], count: 0 },
      denominator: null,
    })
  }
  if (eligible.length === 0) {
    return withholdMetric({
      ...context,
      reason: 'no-eligible-delivered',
      numerator: { ids: [], count: 0 },
      denominator: null,
    })
  }
  const lateIds = sortedIds(lateChanges({ changes: eligible, validationCutoff, ancestry }))
  const eligibleIds = sortedIds(eligible)
  return buildMetricRecord({
    ...context,
    numerator: { ids: lateIds, count: lateIds.length },
    denominator: { ids: eligibleIds, count: eligibleIds.length },
    eligibility: 'eligible',
    status: 'computed',
    value: lateIds.length / eligibleIds.length,
    reason: null,
  })
}
