// Calendar-day arithmetic on YYYY-MM-DD strings (the review date, hand `when`). Pure.
const DATE = /^\d{4}-\d{2}-\d{2}$/

export const isDate = (value) => typeof value === 'string' && DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))

/** Whole days from `from` to `to` (negative when `to` is earlier); null when either is not a date. */
export const daysBetween = (from, to) => {
  if (!isDate(from) || !isDate(to)) return null
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}
