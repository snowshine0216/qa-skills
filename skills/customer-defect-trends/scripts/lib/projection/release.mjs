import { aggregateLeadTime, leadTimeDays } from '../clock/leadTime.mjs'
import { parseBuildNumber } from '../series/buildNumber.mjs'
import {
  classifySeries,
  isTrackedCalendarRelease,
  sortCalendarNames,
  sortStandingBuckets,
} from '../series/defectRelease.mjs'

export const LEAD_TIME_CAPTION = 'Done only; every resolution; waiting not subtracted'

const isDone = (record) => record.statusCategory === 'done'

const countsOf = (records) => {
  const nDone = records.filter(isDone).length
  return {
    volume: records.length,
    nOpen: records.length - nDone,
    nDone,
  }
}

const leadTimeOf = (records, nDone) => {
  const days = records.map(leadTimeDays).filter((value) => typeof value === 'number')
  if (nDone === 0 || days.length === 0) {
    return { nDone, medianDays: null, p75Days: null }
  }
  const { medianDays, p75Days } = aggregateLeadTime(days)
  return { nDone, medianDays, p75Days }
}

const regressionOf = (records, volume) => {
  const count = records.filter((record) => record.regression === true).length
  return { count, rate: volume === 0 ? null : count / volume }
}

const coreStats = (records) => {
  const counts = countsOf(records)
  return {
    ...counts,
    leadTime: leadTimeOf(records, counts.nDone),
  }
}

const withRegression = (records) => ({
  ...coreStats(records),
  regression: regressionOf(records, records.length),
})

const sideOf = (records, field, side) =>
  records.filter((record) => record[field] === side)

const buildBucket = (name, members) => ({
  name,
  series: classifySeries(name),
  ...withRegression(members),
  splits: {
    escalated: {
      yes: withRegression(sideOf(members, 'escalated', true)),
      no: withRegression(sideOf(members, 'escalated', false)),
    },
    regression: {
      yes: coreStats(sideOf(members, 'regression', true)),
      no: coreStats(sideOf(members, 'regression', false)),
    },
  },
})

const bag = () => Object.create(null)

const addMember = (grouped, record) => {
  const name = record.defectRelease
  return Object.assign(bag(), grouped, {
    [name]: [...(grouped[name] ?? []), record],
  })
}

const groupByRelease = (records) => records.reduce(addMember, bag())

const isCalendarName = (name) => classifySeries(name) === 'calendar'

const isStandingName = (name) => classifySeries(name) === 'standing'

const calendarTokenOf = (record) => parseBuildNumber(record.reportBuild).calendar

const generatedTokensOf = (records) =>
  records.map(calendarTokenOf).filter((token) => token !== '')

const generatedMembersFor = (records, name) =>
  records.filter((record) => calendarTokenOf(record) === name)

const splitCountsOf = (records, field) => ({
  yes: records.filter((record) => record[field] === true).length,
  no: records.filter((record) => record[field] === false).length,
})

const generatedSplitsOf = (records) => ({
  escalated: splitCountsOf(records, 'escalated'),
  regression: splitCountsOf(records, 'regression'),
})

const unlabeledGeneratedCount = (records) =>
  records.filter((record) => {
    const raw = record.reportBuild
    if (typeof raw !== 'string' || raw === '') return false
    return calendarTokenOf(record) === ''
  }).length

const calendarBucket = (name, members, records) => {
  const generatedMembers = generatedMembersFor(records, name)
  return {
    ...buildBucket(name, members),
    generated: generatedMembers.length,
    generatedSplits: generatedSplitsOf(generatedMembers),
  }
}

export function projectReleases(records) {
  const grouped = groupByRelease(records)
  const names = Object.keys(grouped)
  const calendarNames = sortCalendarNames([
    ...names.filter(isCalendarName),
    ...generatedTokensOf(records),
  ]).filter(isTrackedCalendarRelease)
  const standingBuckets = sortStandingBuckets(
    names.filter(isStandingName).map((name) => buildBucket(name, grouped[name])),
  )
  return {
    calendar: {
      names: calendarNames,
      buckets: calendarNames.map((name) => calendarBucket(name, grouped[name] ?? [], records)),
      generatedUnlabeled: unlabeledGeneratedCount(records),
    },
    standing: {
      names: standingBuckets.map((bucket) => bucket.name),
      buckets: standingBuckets,
    },
    caption: LEAD_TIME_CAPTION,
  }
}
