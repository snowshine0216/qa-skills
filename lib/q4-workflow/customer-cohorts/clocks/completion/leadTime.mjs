import { MS_PER_DAY, parseClock } from './parse.mjs'

export function leadTimeDays(record) {
  if (record?.statusCategory !== 'done') return null
  const createdMs = parseClock(record.created)
  const doneMs = parseClock(record.firstToDoneAt)
  if (createdMs === null || doneMs === null) return null
  return (doneMs - createdMs) / MS_PER_DAY
}

const medianDays = (sorted) => {
  const n = sorted.length
  const mid = Math.floor(n / 2)
  if (n % 2 === 1) return sorted[mid]
  return (sorted[mid - 1] + sorted[mid]) / 2
}

const p75Days = (sorted) => {
  const rank = Math.ceil(0.75 * sorted.length)
  return sorted[rank - 1]
}

export function aggregateLeadTime(days) {
  const nDone = days.length
  if (nDone === 0) return { nDone: 0, medianDays: null, p75Days: null }
  const sorted = [...days].sort((a, b) => a - b)
  return {
    nDone,
    medianDays: medianDays(sorted),
    p75Days: p75Days(sorted),
  }
}

const categoryOf = (record) => record?.statusCategory ?? record?.currentStatusCategory

const clockDurationStatus = (record) => {
  if (record?.firstToDoneAt == null) return 'missing'
  const createdMs = parseClock(record.created)
  const doneMs = parseClock(record.firstToDoneAt)
  if (createdMs === null || doneMs === null || doneMs < createdMs) return 'invalid'
  return 'measured'
}

const durationStatusOf = (record) => record?.durationStatus || clockDurationStatus(record)

const sidecarMeasuredDays = (record) => {
  const days = record?.durationDays
  return Number.isFinite(days) && days >= 0 ? days : null
}

const measuredDaysOf = (record) => {
  if (durationStatusOf(record) !== 'measured') return null
  if (record?.durationStatus) return sidecarMeasuredDays(record)
  const days = leadTimeDays(record)
  return days !== null && days >= 0 ? days : null
}

export function summarizeLeadTimes(records) {
  const list = Array.isArray(records) ? records : []
  const done = list.filter((record) => categoryOf(record) === 'done')
  const count = (status) => done.filter((record) => durationStatusOf(record) === status).length
  const measured = done.flatMap((record) => {
    const days = measuredDaysOf(record)
    return days === null ? [] : [days]
  })
  const { medianDays: median, p75Days: p75 } = aggregateLeadTime(measured)
  return {
    nDone: done.length,
    nLeadTimeMeasured: count('measured'),
    nMissingDuration: count('missing'),
    nInvalidDuration: count('invalid'),
    medianDays: median,
    p75Days: p75,
  }
}
