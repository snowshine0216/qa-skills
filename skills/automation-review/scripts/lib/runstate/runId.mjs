// Pure: review date in the profile time zone and run-folder allocation
// (`<reviewDate>` then `<reviewDate>-2`, `-3`, …). The newest folder of a date owns that date's publish
// copy (areview-<profile>-<reviewDate>.html is shared by a run and its same-day reruns, #1265/#1266).
import { runId } from '../../../../../lib/qa-review/index.mjs'

/** Calendar date (YYYY-MM-DD) of `date` in `timeZone`. */
export const reviewDateIn = (date, timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

const suffixOf = (name, reviewDate) => {
  if (name === reviewDate) return 1
  const m = new RegExp(`^${reviewDate}-(\\d+)$`).exec(name)
  return m ? Number(m[1]) : 0
}

const highestSuffix = (reviewDate, names) => names.reduce((max, name) => Math.max(max, suffixOf(name, reviewDate)), 0)

/** Next free folder after the highest existing suffix for this date. */
export const allocateRun = (profile, reviewDate, existingNames) => {
  const n = highestSuffix(reviewDate, existingNames) + 1
  return { folder: n === 1 ? reviewDate : `${reviewDate}-${n}`, n, runId: runId(profile, reviewDate, n) }
}

/** The runId of the newest run folder of `reviewDate` among the profile folder's `names`, or null. */
export const newestRunOf = (profile, reviewDate, names) => {
  const n = highestSuffix(reviewDate, names)
  return n === 0 ? null : runId(profile, reviewDate, n)
}
