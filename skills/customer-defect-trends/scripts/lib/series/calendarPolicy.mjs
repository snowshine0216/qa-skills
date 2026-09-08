import { matchNamedBuild, parseBuildNumber } from './buildNumber.mjs'

export const SAME_MONTH_CALENDAR_POLICY = 'customer-defect-trends-calendar/same-month-v1'
export const SHIFTED_CALENDAR_POLICY = 'customer-defect-trends-calendar/shifted-v1'
export const CURRENT_CALENDAR_POLICY = SAME_MONTH_CALENDAR_POLICY

const pad2 = (value) => String(value).padStart(2, '0')

const emptyParse = () => ({ product: null, calendar: '' })

const toShiftedCalendar = (monthIndex, year) => {
  const nextMonth = monthIndex + 2
  if (nextMonth > 12) return `${pad2((year + 1) % 100)}.01`
  return `${pad2(year % 100)}.${pad2(nextMonth)}`
}

const parseShiftedBuildNumber = (value) => {
  const named = matchNamedBuild(value)
  if (!named) return emptyParse()
  return {
    product: named.product,
    calendar: toShiftedCalendar(named.monthIndex, named.year),
  }
}

export function parseBuildNumberByPolicy(value, policyId) {
  if (policyId === SAME_MONTH_CALENDAR_POLICY) return parseBuildNumber(value)
  if (policyId === SHIFTED_CALENDAR_POLICY) return parseShiftedBuildNumber(value)
  throw new Error(`unknown calendar policy: ${policyId}`)
}
