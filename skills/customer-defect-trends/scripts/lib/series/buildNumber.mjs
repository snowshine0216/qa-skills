const MONTHS = Object.freeze([
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
])

const BUILD_NUMBER = /^(.+?)\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})$/i

const pad2 = (value) => String(value).padStart(2, '0')

const toCalendar = (monthIndex, year) => {
  const nextMonth = monthIndex + 2
  if (nextMonth > 12) {
    return `${pad2((year + 1) % 100)}.01`
  }
  return `${pad2(year % 100)}.${pad2(nextMonth)}`
}

export function parseBuildNumber(value) {
  if (typeof value !== 'string' || value === '') {
    return { product: null, calendar: '' }
  }
  const match = value.trim().match(BUILD_NUMBER)
  if (!match) return { product: null, calendar: '' }
  const monthIndex = MONTHS.findIndex((month) => month.toLowerCase() === match[2].toLowerCase())
  if (monthIndex < 0) return { product: null, calendar: '' }
  return {
    product: match[1].trim(),
    calendar: toCalendar(monthIndex, Number(match[3])),
  }
}
