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

const toCalendar = (monthIndex, year) =>
  `${pad2(year % 100)}.${pad2(monthIndex + 1)}`

const emptyParse = () => ({ product: null, calendar: '' })

export function matchNamedBuild(value) {
  if (typeof value !== 'string' || value === '') return null
  const match = value.trim().match(BUILD_NUMBER)
  if (!match) return null
  const monthIndex = MONTHS.findIndex((month) => month.toLowerCase() === match[2].toLowerCase())
  if (monthIndex < 0) return null
  return {
    product: match[1].trim(),
    monthIndex,
    year: Number(match[3]),
  }
}

export function parseBuildNumber(value) {
  const named = matchNamedBuild(value)
  if (!named) return emptyParse()
  return {
    product: named.product,
    calendar: toCalendar(named.monthIndex, named.year),
  }
}
