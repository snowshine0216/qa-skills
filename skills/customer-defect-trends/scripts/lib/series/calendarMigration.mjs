import { parseBuildNumberByPolicy } from './calendarPolicy.mjs'
import { isTrackedCalendarRelease } from './defectRelease.mjs'

const bag = () => Object.create(null)

const isEmptyReportBuild = (record) =>
  typeof record.reportBuild !== 'string' || record.reportBuild === ''

const tokenOf = (record, policyId) =>
  parseBuildNumberByPolicy(record.reportBuild, policyId).calendar

const increment = (counts, key) => Object.assign(bag(), counts, {
  [key]: (counts[key] ?? 0) + 1,
})

const countBy = (items, keyOf) => items.reduce(
  (counts, item) => increment(counts, keyOf(item)),
  bag(),
)

const digestOf = (buckets) => JSON.stringify(
  Object.keys(buckets).toSorted().map((name) => [name, buckets[name]]),
)

const pickBuckets = (buckets, keep) => Object.fromEntries(
  Object.keys(buckets).toSorted().filter(keep).map((name) => [name, buckets[name]]),
)

export function rebuildGeneratedSeries(records, policyId) {
  const emptyRecords = records.filter(isEmptyReportBuild)
  const labeled = records.filter((record) => !isEmptyReportBuild(record))
  const parsed = labeled.map((record) => ({ token: tokenOf(record, policyId) }))
  const unlabeled = parsed.filter((item) => item.token === '')
  const generated = parsed.filter((item) => item.token !== '')
  const buckets = countBy(generated, (item) => item.token)
  return {
    policyId,
    population: records.length,
    empty: emptyRecords.length,
    unlabeled: unlabeled.length,
    generated: generated.length,
    buckets,
    inWindow: pickBuckets(buckets, isTrackedCalendarRelease),
    outOfWindow: pickBuckets(buckets, (name) => !isTrackedCalendarRelease(name)),
    digest: digestOf(buckets),
  }
}

export function reconcileRebuild(rebuild) {
  return rebuild.generated + rebuild.unlabeled + rebuild.empty === rebuild.population
}

export function assignmentBuckets(records) {
  return countBy(records, (record) => record.defectRelease)
}

const unionNames = (before, after) => [...new Set([
  ...Object.keys(before),
  ...Object.keys(after),
])].toSorted()

const movedBuckets = (before, after) => unionNames(before, after).flatMap((calendar) => {
  const left = before[calendar] ?? 0
  const right = after[calendar] ?? 0
  return left === right ? [] : [{ calendar, before: left, after: right }]
})

export function diffCalendarPolicies(records, beforePolicy, afterPolicy) {
  const before = rebuildGeneratedSeries(records, beforePolicy)
  const after = rebuildGeneratedSeries(records, afterPolicy)
  return {
    beforePolicy,
    afterPolicy,
    before,
    after,
    moved: movedBuckets(before.buckets, after.buckets),
    assignment: assignmentBuckets(records),
    totalsReconcile: reconcileRebuild(before) && reconcileRebuild(after),
  }
}
