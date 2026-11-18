// Claim-row contract (SPEC-ledger-core §Data contracts). Pure: returns errors, never throws.
// `feature` holds display facts of the features the plan, run and author lanes name (spec §4.8);
// no metric reads it.
export const LANES = Object.freeze(['pipeline-tc', 'fix', 'defect', 'verify', 'plan-scenario', 'run-finding', 'author-pr', 'escape', 'session-usage', 'feature'])

const DIMENSIONS = ['project', 'view', 'job', 'model']
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonEmptyString = (value) => typeof value === 'string' && value.trim() !== ''

export const isIsoDate = (value) =>
  typeof value === 'string' && ISO_DATE.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value

const isInstant = (value) => typeof value === 'string' && /T/.test(value) && !Number.isNaN(Date.parse(value))

const error = (field, code) => ({ field, code })

const idErrors = (row) => {
  if (!nonEmptyString(row.id)) return [error('id', 'REQUIRED')]
  return LANES.includes(row.lane) && !row.id.startsWith(`${row.lane}:`) ? [error('id', 'LANE_PREFIX_MISMATCH')] : []
}

const dimensionError = (row, field) => {
  if (!(field in row) || row[field] === undefined) return error(field, 'MISSING_USE_NULL')
  if (row[field] === '') return error(field, 'EMPTY_STRING_USE_NULL')
  if (row[field] !== null && typeof row[field] !== 'string') return error(field, 'NOT_STRING_OR_NULL')
  return null
}

const sourceErrors = (source) => {
  if (!isPlainObject(source)) return [error('source', 'NOT_OBJECT')]
  return [
    nonEmptyString(source.kind) ? null : error('source.kind', 'REQUIRED'),
    nonEmptyString(source.ref) ? null : error('source.ref', 'REQUIRED'),
    source.hash === null || (typeof source.hash === 'string' && source.hash.startsWith('sha256:')) ? null : error('source.hash', 'NOT_SHA256'),
    isInstant(source.readAt) ? null : error('source.readAt', 'INVALID_INSTANT'),
  ].filter(Boolean)
}

const revisionErrors = (row) =>
  row.revision === undefined || (Number.isSafeInteger(row.revision) && row.revision > 0) ? [] : [error('revision', 'NOT_POSITIVE_INTEGER')]

export const validateRow = (row) => {
  if (!isPlainObject(row)) return { ok: false, errors: [error('row', 'NOT_OBJECT')] }
  const errors = [
    ...idErrors(row),
    ...(LANES.includes(row.lane) ? [] : [error('lane', 'UNKNOWN_LANE')]),
    ...(isIsoDate(row.date) ? [] : [error('date', 'INVALID_DATE')]),
    ...DIMENSIONS.map((field) => dimensionError(row, field)).filter(Boolean),
    ...(isPlainObject(row.facts) ? [] : [error('facts', 'NOT_OBJECT')]),
    ...sourceErrors(row.source),
    ...revisionErrors(row),
  ]
  return { ok: errors.length === 0, errors }
}
