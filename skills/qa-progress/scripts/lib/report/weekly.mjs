import { weekPeriod } from '../digest/periods.mjs'

// Report weeks reuse the #986 R14 boundaries: [Mon 00:00, next Mon) in Asia/Shanghai.
// A report reads the week its as-of cutoff closes, so a Monday 00:00 cutoff reports
// the week that just ended and a cutoff inside a week reports it to date, as partial.
export const TRAILING_WEEKS = 4
// Live fix capture began with roadmap week 1; earlier weeks were never captured (no reconstruction).
export const CAPTURE_STARTED = '2026-10-15T00:00:00+08:00'
const SHANGHAI_OFFSET_MS = 8 * 3_600_000
const instantBefore = asOf => new Date(Date.parse(asOf) - 1).toISOString()

// One spelling per instant (Asia/Shanghai offset), so equal cutoffs hash and store identically.
export function canonicalInstant(instant) {
  const local = new Date(Date.parse(instant) + SHANGHAI_OFFSET_MS).toISOString()
  const seconds = local.endsWith('.000Z') ? local.slice(0, 19) : local.slice(0, 23)
  return `${seconds}+08:00`
}

// A week ending by capture start was never captured; the week it falls in is a partial capture.
export function captureOf(period) {
  if (Date.parse(period.end) <= Date.parse(CAPTURE_STARTED)) return 'not-captured'
  return Date.parse(period.start) < Date.parse(CAPTURE_STARTED) ? 'partial' : 'full'
}

export const isInCapturedWeek = instant => captureOf(weekPeriod(instant)) !== 'not-captured'

export function weekClosedBy(asOf) {
  const { start, end } = weekPeriod(instantBefore(asOf))
  return { kind: 'week', start, end, cutoff: asOf, partial: Date.parse(asOf) < Date.parse(end) }
}

// The complete weeks before the report week, oldest first.
export function trailingWeeks(week, count = TRAILING_WEEKS) {
  if (count === 0) return []
  const previous = weekClosedBy(week.start)
  return [...trailingWeeks(previous, count - 1), previous]
}
