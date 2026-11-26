// Field checks shared by the formal record parsers (records.mjs, compareRecord.mjs, walksRecord.mjs). Pure.
// A record that breaks its schema returns { problems } and no facts, so the reader quarantines it instead of
// guessing; unknown stays null, never 0.
export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
export const isCount = (v) => Number.isSafeInteger(v) && v >= 0
export const countOrNull = (v) => v === null || isCount(v)
export const isText = (v) => typeof v === 'string' && v.trim() !== ''
export const textOrNull = (v) => v === null || isText(v)
export const instantOrNull = (v) => v === null || (typeof v === 'string' && !Number.isNaN(Date.parse(v)))
export const nullable = (v) => (v === undefined ? null : v)

// [field, test, message]: one check per field; a failed check is one problem line.
const problemsOf = (record, checks) => checks.filter(([field, ok]) => !ok(nullable(record[field]), record)).map(([field, , message]) => `${field}: ${message}`)
export const counts = (fields) => fields.map((f) => [f, countOrNull, 'not a count or null'])
export const instants = (fields) => fields.map((f) => [f, instantOrNull, 'not an instant or null'])

export const checked = (record, schema, checks, build) => {
  if (!isObject(record)) return { problems: ['record: not an object'] }
  if (record.schema !== schema) return { problems: [`schema: expected ${schema}`] }
  const problems = problemsOf(record, checks)
  return problems.length ? { problems } : { facts: build(record) }
}
