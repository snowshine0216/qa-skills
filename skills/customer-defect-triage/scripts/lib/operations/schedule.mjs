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

export const shanghaiHour = (iso) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: SHANGHAI_TZ, hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  return Number(parts.find((part) => part.type === 'hour')?.value)
}
