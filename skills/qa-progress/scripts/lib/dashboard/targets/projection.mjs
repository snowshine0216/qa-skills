import { shiftCalendarDate } from '../calendar/dates.mjs'

const datePattern = /^\d{4}-\d{2}-\d{2}$/

function assertRange(range) {
  if (!datePattern.test(range?.start ?? '') || !datePattern.test(range?.end ?? '') || range.start >= range.end) {
    throw new Error('INVALID_TARGET_RANGE')
  }
}

export function targetSegments(range, targets, { metricId = null, unit = null } = {}) {
  const calendar = range?.startDate
    ? { start: range.startDate, end: shiftCalendarDate(range.endDate, 1) }
    : { start: range?.start, end: range?.end }
  if (calendar.start?.includes('T')) calendar.end = calendar.end?.slice(0, 10), calendar.start = calendar.start.slice(0, 10)
  assertRange(calendar)
  const applicable = targets.filter(target => (!metricId || target.metricId === metricId) &&
    (!unit || target.unit === unit) && datePattern.test(target.effectiveDate))
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
  const boundaries = [...new Set([calendar.start, calendar.end, ...applicable
    .map(target => target.effectiveDate).filter(date => date > calendar.start && date < calendar.end)])].sort()
  return boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1]
    const active = applicable.filter(target => target.effectiveDate <= start).at(-1)
    return { start, end, target: active?.value ?? null }
  })
}
