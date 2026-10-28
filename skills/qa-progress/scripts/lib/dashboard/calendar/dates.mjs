const DAY_MS = 86_400_000

function calendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) throw new Error('INVALID_CALENDAR_DATE')
  const parsed = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error('INVALID_CALENDAR_DATE')
  }
  return parsed
}

function dateText(date) {
  return date.toISOString().slice(0, 10)
}

export function shiftCalendarDate(value, days) {
  return dateText(new Date(+calendarDate(value) + days * DAY_MS))
}

export function shanghaiToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

export function calendarDays(startDate, endDate) {
  calendarDate(startDate)
  calendarDate(endDate)
  if (startDate > endDate) throw new Error('REVERSED_CALENDAR_RANGE')
  const count = Math.round((+calendarDate(endDate) - +calendarDate(startDate)) / DAY_MS) + 1
  return Array.from({ length: count }, (_, index) => shiftCalendarDate(startDate, index))
}

export function calendarRange(startDate, endDate) {
  const days = calendarDays(startDate, endDate)
  return {
    startDate,
    endDate,
    start: new Date(`${startDate}T00:00:00+08:00`).toISOString(),
    end: new Date(`${shiftCalendarDate(endDate, 1)}T00:00:00+08:00`).toISOString(),
    bounds: '[start,end)',
    timeZone: 'Asia/Shanghai',
    days,
  }
}
