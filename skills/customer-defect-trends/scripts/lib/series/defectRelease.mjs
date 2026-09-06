export const CALENDAR_SHAPED = /^\d{2}\.\d{2}(\.\d+)?( \([^)]+\))?$/

export function isCalendarShaped(name) {
  return typeof name === 'string' && name !== '' && CALENDAR_SHAPED.test(name)
}

export function classifySeries(name) {
  return isCalendarShaped(name) ? 'calendar' : 'standing'
}

export const CALENDAR_FLOOR = Object.freeze({ yy: 25, mm: 10 })
export const CALENDAR_CEILING = Object.freeze({ yy: 26, mm: 12 })

const compareYymm = (left, right) => {
  if (left.yy !== right.yy) return left.yy - right.yy
  return left.mm - right.mm
}

export function calendarSortKey(name) {
  if (!isCalendarShaped(name)) return null
  const match = name.match(/^(\d{2})\.(\d{2})(?:\.(\d+))?/)
  if (!match) return null
  return {
    yy: Number(match[1]),
    mm: Number(match[2]),
    patch: match[3] === undefined ? 0 : Number(match[3]),
  }
}

export function isTrackedCalendarRelease(name) {
  const key = calendarSortKey(name)
  if (key === null || key.patch !== 0) return false
  if (compareYymm(key, CALENDAR_FLOOR) < 0) return false
  return compareYymm(key, CALENDAR_CEILING) < 0
}

const byCalendarKey = (left, right) => {
  const a = calendarSortKey(left)
  const b = calendarSortKey(right)
  if (a.yy !== b.yy) return a.yy - b.yy
  if (a.mm !== b.mm) return a.mm - b.mm
  return a.patch - b.patch
}

export function sortCalendarNames(names) {
  return [...new Set(names)].toSorted(byCalendarKey)
}

const isNever = (bucket) => bucket.name === 'Never'
const isEmptyName = (bucket) => bucket.name === ''
const isRemainingStanding = (bucket) => !isNever(bucket) && !isEmptyName(bucket)

const byVolumeThenName = (left, right) => {
  if (right.volume !== left.volume) return right.volume - left.volume
  return left.name.localeCompare(right.name)
}

export function sortStandingBuckets(buckets) {
  return [
    ...buckets.filter(isNever),
    ...buckets.filter(isRemainingStanding).toSorted(byVolumeThenName),
    ...buckets.filter(isEmptyName),
  ]
}
