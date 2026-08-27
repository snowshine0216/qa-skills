import { TIMEZONE, WINDOW_LABEL } from './constants.mjs'

const MONTH = Object.freeze([
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
])

const pad = (value) => String(value).padStart(2, '0')

const instantOf = (now) => {
  if (now == null) return Date.now()
  if (typeof now === 'number' && Number.isFinite(now)) return now
  const parsed = Date.parse(now)
  return Number.isFinite(parsed) ? parsed : Date.now()
}

const partsOf = (ms, timeZone) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms))
  const get = (type) => parts.find((part) => part.type === type)?.value
  return {
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    date: `${get('year')}-${get('month')}-${get('day')}`,
  }
}

const zonedEpoch = (date, hour, minute, timeZone) => {
  const asUtc = Date.parse(`${date}T${pad(hour)}:${pad(minute)}:00.000Z`)
  const local = partsOf(asUtc, timeZone)
  const localAsUtc = Date.parse(`${local.date}T${pad(local.hour)}:${pad(local.minute)}:00.000Z`)
  return asUtc - (localAsUtc - asUtc)
}

const isoAt = (ms) => new Date(ms).toISOString()
const startOfDate = (date, timeZone) => isoAt(zonedEpoch(date, 0, 0, timeZone))

const ymd = (date) => {
  const [year, month, day] = String(date).split('-').map(Number)
  return { year, month, day }
}

const nextDate = (date) => {
  const { year, month, day } = ymd(date)
  const next = new Date(Date.UTC(year, month - 1, day + 1))
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`
}

const quarterIndex = (month) => Math.floor((month - 1) / 3)
const startMonthOf = (index) => index * 3 + 1

const quarterMeta = (year, index) => {
  const startMonth = startMonthOf(index)
  return {
    year,
    index,
    quarter: index + 1,
    startMonth,
    id: `${year}-Q${index + 1}`,
    startDate: `${year}-${pad(startMonth)}-01`,
  }
}

const shiftQuarter = (year, index, delta) => {
  const absolute = year * 4 + index + delta
  return quarterMeta(Math.floor(absolute / 4), ((absolute % 4) + 4) % 4)
}

const lastDayOf = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate()

const quarterSpanLabel = (meta, through) =>
  `${meta.year} Q${meta.quarter} · ${MONTH[meta.startMonth - 1]} 1 → ${through}`

const closedQuarterThrough = (meta) => {
  const endMonth = meta.startMonth + 2
  return `${MONTH[endMonth - 1]} ${lastDayOf(meta.year, endMonth)}`
}

const freezeQuarter = ({ meta, date, end, label, timeZone }) => Object.freeze({
  timezone: timeZone,
  kind: 'quarter',
  label,
  date,
  quarter: meta.id,
  start: startOfDate(meta.startDate, timeZone),
  end,
})

export const primaryWindow = (now, timeZone = TIMEZONE) => {
  const date = partsOf(instantOf(now), timeZone).date
  return Object.freeze({
    timezone: timeZone,
    label: WINDOW_LABEL,
    date,
    start: startOfDate(date, timeZone),
    end: isoAt(zonedEpoch(date, 18, 0, timeZone)),
  })
}

export const quarterWindow = (now, timeZone = TIMEZONE) => {
  const instant = instantOf(now)
  const date = partsOf(instant, timeZone).date
  const { year, month } = ymd(date)
  const meta = quarterMeta(year, quarterIndex(month))
  return freezeQuarter({
    meta, date, timeZone, end: isoAt(instant), label: quarterSpanLabel(meta, 'now'),
  })
}

export const previousQuarterWindow = (now, timeZone = TIMEZONE) => {
  const date = partsOf(instantOf(now), timeZone).date
  const { year, month } = ymd(date)
  const meta = shiftQuarter(year, quarterIndex(month), -1)
  return freezeQuarter({
    meta,
    date: meta.startDate,
    timeZone,
    end: quarterWindow(now, timeZone).start,
    label: quarterSpanLabel(meta, closedQuarterThrough(meta)),
  })
}

export const namedQuarterWindow = (quarterId, now, timeZone = TIMEZONE) => {
  const current = quarterWindow(now, timeZone)
  if (!quarterId || quarterId === current.quarter) return current
  const match = String(quarterId).match(/^(\d{4})-Q([1-4])$/)
  if (!match) return current
  const meta = quarterMeta(Number(match[1]), Number(match[2]) - 1)
  const next = shiftQuarter(meta.year, meta.index, 1)
  return freezeQuarter({
    meta,
    date: partsOf(instantOf(now), timeZone).date,
    timeZone,
    end: startOfDate(next.startDate, timeZone),
    label: quarterSpanLabel(meta, closedQuarterThrough(meta)),
  })
}

export const dayWindow = (date, timeZone = TIMEZONE) => Object.freeze({
  timezone: timeZone,
  kind: 'day',
  label: `${date} · full day Asia/Shanghai`,
  date,
  start: startOfDate(date, timeZone),
  end: startOfDate(nextDate(date), timeZone),
})

export const summaryWindow = ({ now, date, quarter } = {}, timeZone = TIMEZONE) => {
  if (date) return dayWindow(date, timeZone)
  if (quarter) return namedQuarterWindow(quarter, now, timeZone)
  return quarterWindow(now, timeZone)
}

export const quarterOptions = (now, timeZone = TIMEZONE) => {
  const current = quarterWindow(now, timeZone)
  const previous = previousQuarterWindow(now, timeZone)
  return Object.freeze([
    Object.freeze({ value: current.quarter, label: current.label }),
    Object.freeze({ value: previous.quarter, label: previous.label }),
  ])
}

export const inWindow = (at, window) => {
  const ms = Date.parse(at)
  return Number.isFinite(ms) && ms >= Date.parse(window.start) && ms <= Date.parse(window.end)
}
