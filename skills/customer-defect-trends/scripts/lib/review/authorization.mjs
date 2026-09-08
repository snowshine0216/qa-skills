import { AUTHORIZATION_SCHEMA_VERSION, QUALIFIABLE_FIELDS } from './schema.mjs'

export const AUTHORIZATION_KEYS = Object.freeze([
  'schemaVersion',
  'owner',
  'authorizedAt',
  'expiresAt',
  'nextCheckpointAt',
  'snapshotId',
  'populationDigest',
  'fields',
  'groups',
  'evidenceVersion',
  'classifierVersion',
  'rubricVersion',
  'policyVersion',
  'auditReceiptId',
  'errorBudgetLineage',
  'exclusions',
  'stopRules',
])

const throwInvalid = (message) => {
  throw new Error(message)
}

const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string')

function assertExactKeys(auth) {
  if (!auth || typeof auth !== 'object' || Array.isArray(auth)) {
    throwInvalid('authorization must be an object')
  }
  const present = Object.keys(auth)
  const extra = present.filter((key) => !AUTHORIZATION_KEYS.includes(key))
  if (extra.length > 0) throwInvalid(`authorization has unexpected key: ${extra[0]}`)
  const missing = AUTHORIZATION_KEYS.filter((key) => !Object.hasOwn(auth, key))
  if (missing.length > 0) throwInvalid(`authorization missing key: ${missing[0]}`)
}

export function validateAuthorization(auth) {
  assertExactKeys(auth)
  if (auth.schemaVersion !== AUTHORIZATION_SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${AUTHORIZATION_SCHEMA_VERSION}`)
  }
  if (!isStringArray(auth.fields) || auth.fields.some((field) => !QUALIFIABLE_FIELDS.includes(field))) {
    throwInvalid('fields must be qualifiable field names')
  }
  if (!isStringArray(auth.groups) || !isStringArray(auth.errorBudgetLineage)) {
    throwInvalid('groups and errorBudgetLineage must be string arrays')
  }
  if (!isStringArray(auth.exclusions) || !isStringArray(auth.stopRules)) {
    throwInvalid('exclusions and stopRules must be string arrays')
  }
  return auth
}

const atOrAfter = (now, iso) => Date.parse(now) >= Date.parse(iso)

export function isAuthorizationValid(auth, { now, snapshotId } = {}) {
  try {
    validateAuthorization(auth)
  } catch {
    return false
  }
  if (snapshotId != null && auth.snapshotId !== snapshotId) return false
  if (now == null || Number.isNaN(Date.parse(now))) return false
  if (atOrAfter(now, auth.expiresAt) || atOrAfter(now, auth.nextCheckpointAt)) return false
  return true
}

const versionsOf = (value) => ({
  evidenceVersion: value?.evidenceVersion,
  classifierVersion: value?.classifierVersion,
  rubricVersion: value?.rubricVersion,
  policyVersion: value?.policyVersion,
})

const versionsMatch = (left, right) => {
  const a = versionsOf(left)
  const b = versionsOf(right)
  return a.evidenceVersion === b.evidenceVersion
    && a.classifierVersion === b.classifierVersion
    && a.rubricVersion === b.rubricVersion
    && a.policyVersion === b.policyVersion
}

function fieldGatesPass(assessment, field) {
  if (assessment?.gatesPass === true) return true
  if (assessment?.gatesPass?.[field] === true) return true
  return assessment?.proposed?.[field]?.gatesPass === true
}

export function canAutoAccept({ auth, field, groupId, assessment, now } = {}) {
  if (!isAuthorizationValid(auth, { now, snapshotId: assessment?.snapshotId })) return false
  if (!auth.fields.includes(field) || !auth.groups.includes(groupId)) return false
  if (assessment?.outcome !== 'classified') return false
  if (!versionsMatch(auth, assessment)) return false
  return fieldGatesPass(assessment, field)
}

const sortValue = (value) => {
  if (Array.isArray(value)) return value.map(sortValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])]))
  }
  return value
}

const sameValue = (left, right) => JSON.stringify(sortValue(left)) === JSON.stringify(sortValue(right))

function proposedValue(assessment, field) {
  const proposed = field ? assessment?.proposed?.[field] : null
  if (proposed && Object.hasOwn(proposed, 'value')) return proposed.value
  if (proposed && Object.hasOwn(proposed, 'values')) return proposed.values
  return assessment?.value ?? assessment?.proposedValue ?? proposed ?? null
}

export function carryForward({ previousDecision, assessment, auth, now } = {}) {
  if (!previousDecision || !assessment) return false
  if (!isAuthorizationValid(auth, { now, snapshotId: assessment.snapshotId })) return false
  if (previousDecision.conflict === true || previousDecision.sourceHealthInvalid === true) return false
  if (assessment.conflict === true || assessment.sourceHealth === 'invalid') return false
  if (previousDecision.sourceBundleDigest !== assessment.sourceBundleDigest) return false
  if (!versionsMatch(previousDecision, assessment) || !versionsMatch(auth, assessment)) return false
  return sameValue(previousDecision.value, proposedValue(assessment, previousDecision.field))
}
