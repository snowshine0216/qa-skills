export const TIMING_SCHEMA_VERSION = 'customer-defect-trends-timing/v1'

export const TIMING_KEYS = Object.freeze([
  'schemaVersion',
  'key',
  'snapshotAt',
  'firstCompletionAt',
  'latestCompletionAt',
  'reopenCount',
  'currentStatusCategory',
  'openAgeDays',
  'firstCompletionProvenance',
  'durationDays',
  'durationStatus',
  'historyComplete',
])

const PROVENANCE = Object.freeze(['changelog', 'resolutiondate-fallback', 'none'])
const DURATION_STATUS = Object.freeze(['measured', 'missing', 'invalid', 'not-applicable'])

const isIsoLike = (value) => typeof value === 'string' && value.length > 0 && !Number.isNaN(Date.parse(value))

const throwInvalid = (message) => {
  throw new Error(message)
}

function assertExactKeys(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid('timing sidecar must be an object')
  }
  const present = Object.keys(value)
  const extra = present.filter((key) => !TIMING_KEYS.includes(key))
  if (extra.length > 0) throwInvalid(`timing sidecar has unexpected key: ${extra[0]}`)
  const missing = TIMING_KEYS.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throwInvalid(`timing sidecar missing key: ${missing[0]}`)
}

const assertNullableClock = (value, label) => {
  if (value === null) return
  if (!isIsoLike(value)) throwInvalid(`${label} must be an ISO timestamp or null`)
}

const assertNullableNumber = (value, label) => {
  if (value === null) return
  if (!Number.isFinite(value)) throwInvalid(`${label} must be a finite number or null`)
}

export function validateTiming(timing) {
  assertExactKeys(timing)
  if (timing.schemaVersion !== TIMING_SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${TIMING_SCHEMA_VERSION}`)
  }
  if (typeof timing.key !== 'string' || timing.key.length === 0) {
    throwInvalid('key must be a non-empty string')
  }
  if (!isIsoLike(timing.snapshotAt)) throwInvalid('snapshotAt must be an ISO timestamp')
  assertNullableClock(timing.firstCompletionAt, 'firstCompletionAt')
  assertNullableClock(timing.latestCompletionAt, 'latestCompletionAt')
  if (!Number.isInteger(timing.reopenCount) || timing.reopenCount < 0) {
    throwInvalid('reopenCount must be a non-negative integer')
  }
  if (!(timing.currentStatusCategory === null || typeof timing.currentStatusCategory === 'string')) {
    throwInvalid('currentStatusCategory must be a string or null')
  }
  assertNullableNumber(timing.openAgeDays, 'openAgeDays')
  if (!PROVENANCE.includes(timing.firstCompletionProvenance)) {
    throwInvalid('firstCompletionProvenance is invalid')
  }
  assertNullableNumber(timing.durationDays, 'durationDays')
  if (!DURATION_STATUS.includes(timing.durationStatus)) {
    throwInvalid('durationStatus is invalid')
  }
  if (typeof timing.historyComplete !== 'boolean') {
    throwInvalid('historyComplete must be a boolean')
  }
  return timing
}
