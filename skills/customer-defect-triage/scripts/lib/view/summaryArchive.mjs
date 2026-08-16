import { primaryWindow } from './window.mjs'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAYS = 90

export const isSummaryDate = (value) => DATE.test(value ?? '')

export const listSummaryDates = (archive, today, maxDays = MAX_DAYS) => {
  const cutoff = Date.parse(`${today}T00:00:00.000Z`) - (maxDays - 1) * 86_400_000
  const dates = Object.keys(archive ?? {})
    .filter(isSummaryDate)
    .filter((date) => Date.parse(`${date}T00:00:00.000Z`) >= cutoff)
  const listed = isSummaryDate(today) && !dates.includes(today) ? [today, ...dates] : dates
  return Object.freeze(listed.toSorted().toReversed())
}

export const readSummaryDate = (archive, date, today, maxDays = MAX_DAYS) => {
  if (!isSummaryDate(date)) return null
  if (!listSummaryDates(archive, today, maxDays).includes(date)) return null
  return archive[date] ?? null
}

export const putTodaySummary = (archive, date, snapshot) => {
  if (!isSummaryDate(date)) throw new Error('summary date must be YYYY-MM-DD')
  return Object.freeze({
    ...Object.fromEntries(Object.entries(archive ?? {}).filter(([key]) => key !== date)),
    [date]: snapshot,
  })
}

export const writeTodaySummary = (archive, now, snapshot) =>
  putTodaySummary(archive, primaryWindow(now).date, snapshot)
