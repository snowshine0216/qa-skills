// Asia/Shanghai calendar periods (spec R14, AC40). Weeks [Mon 00:00, next Mon);
// Friday 16:00 is partial week-to-date; months [1st, next 1st).
const ZONE = '+08:00'
const pad = value => String(value).padStart(2, '0')
const stamp = (year, month, day, hour = 0, minute = 0) =>
  `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00${ZONE}`

function parts(instant) {
  const date = new Date(instant)
  // Interpret the instant in +08 by shifting UTC get methods after offset.
  const local = new Date(date.getTime() + 8 * 3600_000)
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate(),
    weekday: local.getUTCDay(), hour: local.getUTCHours(), minute: local.getUTCMinutes() }
}

function addDays(year, month, day, delta) {
  const date = new Date(Date.UTC(year, month - 1, day + delta))
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
}

export function weekPeriod(asOf) {
  const local = parts(asOf)
  const mondayOffset = (local.weekday + 6) % 7
  const start = addDays(local.year, local.month, local.day, -mondayOffset)
  const end = addDays(start.year, start.month, start.day, 7)
  const fridayPartial = local.weekday === 5 && (local.hour > 16 || local.hour === 16 && local.minute >= 0)
  return { kind: 'week', start: stamp(start.year, start.month, start.day), end: stamp(end.year, end.month, end.day),
    partial: fridayPartial || local.weekday < 5 || (local.weekday === 5 && local.hour < 16),
    cutoff: asOf, preparation: null, review: null, delivery: null }
}

export function monthPeriod(asOf) {
  const local = parts(asOf)
  const start = stamp(local.year, local.month, 1)
  const next = local.month === 12 ? stamp(local.year + 1, 1, 1) : stamp(local.year, local.month + 1, 1)
  return { kind: 'month', start, end: next, partial: local.day !== 1 || local.hour !== 0, cutoff: asOf,
    preparation: null, review: null, delivery: null }
}

export function bindLifecycle(period, { preparation, review, delivery } = {}) {
  return { ...period, preparation: preparation ?? null, review: review ?? null, delivery: delivery ?? null }
}

export function monthTotalsFromEvents(events, month) {
  // Owning calendar-month events only — never sum overlapping weekly totals.
  return events.filter(event => event.owningMonth === month.start)
}
