export const SHANGHAI_TZ = 'Asia/Shanghai'
export const HOURLY_CRON = '0 * * * *'

const HOUR_MS = 60 * 60 * 1000

export const expectedHourlyTicks = (startIso, endIso) => {
  const start = Date.parse(startIso)
  const end = Date.parse(endIso)
  const ticks = []
  for (let at = start; at < end; at += HOUR_MS) ticks.push(new Date(at).toISOString())
  return ticks
}

export const countMissedHourlyTriggers = (expected, actual) => {
  const seen = new Set(actual ?? [])
  return (expected ?? []).filter((tick) => !seen.has(tick)).length
}

const shanghaiParts = (iso, options) => new Intl.DateTimeFormat('en-GB', {
  timeZone: SHANGHAI_TZ, ...options,
}).formatToParts(new Date(iso))

const partValue = (parts, type) => parts.find((part) => part.type === type)?.value

export const shanghaiHour = (iso) => Number(partValue(shanghaiParts(iso, {
  hour: '2-digit', hourCycle: 'h23',
}), 'hour'))

export const hourlyRunId = (iso) => {
  const parts = shanghaiParts(iso, {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  })
  return `run-${partValue(parts, 'year')}-${partValue(parts, 'month')}-${partValue(parts, 'day')}T${partValue(parts, 'hour')}`
}
