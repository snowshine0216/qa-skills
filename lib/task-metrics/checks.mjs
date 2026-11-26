// Small value checks shared by the task-metrics validators. Pure: each returns an error list.

export const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

export const childPath = (path, key) => (path === '' ? key : `${path}.${key}`)

const ISO_WITH_OFFSET = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(\.\d{1,9})?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/

// A real calendar date: Date.UTC rolls 2026-02-31 over, so the parts must survive a round trip.
const isCalendarDate = (y, m, d) => {
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

export const isIsoWithOffset = (v) => {
  const match = typeof v === 'string' ? ISO_WITH_OFFSET.exec(v) : null
  return Boolean(match) && isCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]))
}

const fail = (path, message) => [`${path}: ${message}`]

export const nonEmptyString = (v, path) => (typeof v === 'string' && v !== '' ? [] : fail(path, 'must be a non-empty string'))

export const stringOrNull = (v, path) => (v === null || (typeof v === 'string' && v !== '') ? [] : fail(path, 'must be a string or null'))

export const booleanOrNull = (v, path) => (v === null || typeof v === 'boolean' ? [] : fail(path, 'must be a boolean or null'))

export const timestamp = (v, path) => (isIsoWithOffset(v) ? [] : fail(path, 'must be an ISO-8601 timestamp with an offset'))

export const finiteNumber = (v, path) => (typeof v === 'number' && Number.isFinite(v) ? [] : fail(path, 'must be a finite number'))

export const isNumber = (v) => typeof v === 'number' && Number.isFinite(v)

export const requiredKeys = (obj, keys, path) => keys.filter((k) => !(k in obj)).map((k) => `${childPath(path, k)}: is required`)

export const unknownKeys = (obj, keys, path) => Object.keys(obj).filter((k) => !keys.includes(k)).map((k) => `${childPath(path, k)}: unknown key`)

// Present keys only: a missing one is reported once, by requiredKeys.
export const checkPresent = (obj, rules, path) =>
  Object.entries(rules).filter(([k]) => k in obj).flatMap(([k, rule]) => rule(obj[k], childPath(path, k)))
