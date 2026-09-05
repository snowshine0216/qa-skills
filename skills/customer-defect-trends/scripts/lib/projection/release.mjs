import { aggregateLeadTime, leadTimeDays } from '../clock/leadTime.mjs'
import { classifySeries, sortCalendarNames, sortStandingBuckets } from '../series/defectRelease.mjs'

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

export function projectReleases(records) {
  const grouped = groupByRelease(records)
  const names = Object.keys(grouped)
  const calendarNames = sortCalendarNames(names.filter(isCalendarName))
  const standingBuckets = sortStandingBuckets(
    names.filter(isStandingName).map((name) => buildBucket(name, grouped[name])),
  )
  return {
    calendar: {
      names: calendarNames,
      buckets: calendarNames.map((name) => buildBucket(name, grouped[name])),
    },
    standing: {
      names: standingBuckets.map((bucket) => bucket.name),
      buckets: standingBuckets,
    },
    caption: LEAD_TIME_CAPTION,
  }
}
