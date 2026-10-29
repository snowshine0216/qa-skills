const zonedTimestamp = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](\d{2}):(\d{2}))$/

const representableFraction = fraction => fraction == null || !/[1-9]/.test(fraction.slice(3))

function validCalendarParts(match) {
  const [, year, month, day, hour, minute, second, fraction, , offsetHour, offsetMinute] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  const validDate = date.getUTCFullYear() === Number(year) &&
    date.getUTCMonth() === Number(month) - 1 && date.getUTCDate() === Number(day)
  const validTime = Number(hour) < 24 && Number(minute) < 60 && Number(second) < 60
  const validOffset = offsetHour == null || (Number(offsetHour) < 24 && Number(offsetMinute) < 60)
  return validDate && validTime && validOffset && representableFraction(fraction)
}

export function authoritativeInstant(value, precision = null) {
  if (typeof value !== 'string' || (precision != null && !['instant', 'timestamp'].includes(precision))) {
    return null
  }
  const match = value.match(zonedTimestamp)
  if (!match || !validCalendarParts(match)) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

export const authoritativeObservation = claim =>
  authoritativeInstant(claim?.observedAt, claim?.observedPrecision)
