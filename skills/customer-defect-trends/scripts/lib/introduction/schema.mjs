import { join } from 'node:path'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { FORBIDDEN_RECORD_KEYS } from '../record/schema.mjs'
import { SOURCE_KINDS, validateSource } from './source.mjs'

export { SOURCE_KINDS, validateSource }

export const INTRODUCTION_SCHEMA_VERSION = 'customer-defect-trends-introduction/v1'

export const INTRODUCTION_DECISIONS = Object.freeze([
  'in-cohort',
  'not-in-cohort',
  'unresolved',
])

const INTRODUCTION_KEYS = Object.freeze([
  'schemaVersion',
  'key',
  'release',
  'introducedByFeature',
  'decision',
  'gist',
  'source',
])

const KEY_PATTERN = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/

const throwInvalid = (message) => {
  throw new Error(message)
}

function assertIntroductionKeys(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid('introduction must be an object')
  }
  const present = Object.keys(value)
  const extra = present.filter((key) => !INTRODUCTION_KEYS.includes(key))
  if (extra.length > 0) {
    const forbidden = extra.find((key) => FORBIDDEN_RECORD_KEYS.includes(key))
    if (forbidden) throwInvalid(`introduction must not store forbidden key: ${forbidden}`)
    throwInvalid(`introduction has unexpected key: ${extra[0]}`)
  }
  const missing = INTRODUCTION_KEYS.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throwInvalid(`introduction missing key: ${missing[0]}`)
}

function assertIssueKey(value, label) {
  if (typeof value !== 'string' || !KEY_PATTERN.test(value)) {
    throwInvalid(`${label} must be a Jira issue key`)
  }
}

function assertIntroducedByFeature(value) {
  if (value.decision === 'in-cohort') {
    assertIssueKey(value.introducedByFeature, 'introducedByFeature')
    return
  }
  if (value.introducedByFeature !== null) {
    throwInvalid('introducedByFeature must be null when decision is not in-cohort')
  }
}

function normalizeIntroduction(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid('introduction must be an object')
  }
  if (Object.hasOwn(value, 'source')) return value
  return { ...value, source: null }
}

export function validateIntroduction(value) {
  const normalized = normalizeIntroduction(value)
  assertIntroductionKeys(normalized)
  if (normalized.schemaVersion !== INTRODUCTION_SCHEMA_VERSION) {
    throwInvalid(`schemaVersion must be ${INTRODUCTION_SCHEMA_VERSION}`)
  }
  assertIssueKey(normalized.key, 'key')
  if (!isReleaseToken(normalized.release)) throwInvalid('release must be a YY.MM token')
  if (!INTRODUCTION_DECISIONS.includes(normalized.decision)) {
    throwInvalid('decision must be in-cohort, not-in-cohort, or unresolved')
  }
  assertIntroducedByFeature(normalized)
  if (typeof normalized.gist !== 'string' || normalized.gist.length === 0) {
    throwInvalid('gist must be a non-empty string')
  }
  validateSource(normalized.source)
  return normalized
}

function assertSafeSegment(value, label) {
  if (typeof value !== 'string' || value.includes('/') || value.includes('\\') || value.includes('..')) {
    throw new Error(`unsafe ${label}: ${value}`)
  }
}

export function introductionStampPath(publishedRoot, release, key) {
  assertSafeSegment(key, 'introduction key')
  assertSafeSegment(release, 'introduction release')
  if (!isReleaseToken(release)) throw new Error(`invalid release token: ${release}`)
  return join(publishedRoot, 'cohorts', release, 'introductions', `${key}.json`)
}
