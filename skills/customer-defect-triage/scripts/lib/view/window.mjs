import { TIMEZONE, WINDOW_LABEL } from './constants.mjs'

const pad = (value) => String(value).padStart(2, '0')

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

export const primaryWindow = (now, timeZone = TIMEZONE) => {
  const instant = now == null ? Date.now() : Date.parse(now)
  const date = partsOf(Number.isFinite(instant) ? instant : Date.now(), timeZone).date
  return Object.freeze({
    timezone: timeZone,
    label: WINDOW_LABEL,
    date,
    start: new Date(zonedEpoch(date, 0, 0, timeZone)).toISOString(),
    end: new Date(zonedEpoch(date, 18, 0, timeZone)).toISOString(),
  })
}

export const inWindow = (at, window) => {
  const ms = Date.parse(at)
  return Number.isFinite(ms) && ms >= Date.parse(window.start) && ms <= Date.parse(window.end)
}
