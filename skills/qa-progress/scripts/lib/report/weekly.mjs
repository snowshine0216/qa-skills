import { weekPeriod } from '../digest/periods.mjs'

// Report weeks reuse the #986 R14 boundaries: [Mon 00:00, next Mon) in Asia/Shanghai.
// A report reads the week its as-of cutoff closes, so a Monday 00:00 cutoff reports
// the week that just ended and a cutoff inside a week reports it to date, as partial.
export const TRAILING_WEEKS = 4
const instantBefore = asOf => new Date(Date.parse(asOf) - 1).toISOString()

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
