import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { FORBIDDEN_RECORD_KEYS } from '../record/schema.mjs'

export const SOURCE_KINDS = Object.freeze(['feature', 'defect', 'other'])

const SOURCE_KEYS = Object.freeze(['kind', 'id', 'release'])
const JIRA_KEY = /^[A-Z][A-Z0-9]+-[A-Z0-9]+$/
const DEFECT_ID = /^DE[0-9]+$/i

const throwInvalid = (message) => {
  throw new Error(message)
}

function assertSourceKeys(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throwInvalid('source must be an object')
  }
  const present = Object.keys(value)
  const extra = present.filter((key) => !SOURCE_KEYS.includes(key))
  if (extra.length > 0) {
    const forbidden = extra.find((key) => FORBIDDEN_RECORD_KEYS.includes(key))
    if (forbidden) throwInvalid(`source must not store forbidden key: ${forbidden}`)
    throwInvalid(`source has unexpected key: ${extra[0]}`)
  }
  const missing = SOURCE_KEYS.filter((key) => !Object.hasOwn(value, key))
  if (missing.length > 0) throwInvalid(`source missing key: ${missing[0]}`)
}

function assertFeatureId(id) {
  if (typeof id !== 'string' || !JIRA_KEY.test(id)) {
    throwInvalid('source.id must be a Jira issue key when kind is feature')
  }
}

function assertDefectId(id) {
  if (typeof id !== 'string' || !(JIRA_KEY.test(id) || DEFECT_ID.test(id))) {
    throwInvalid('source.id must be a Jira issue key or DE-number when kind is defect')
  }
}

function assertOtherId(id) {
  if (typeof id !== 'string' || id.length === 0) {
    throwInvalid('source.id must be a non-empty string when kind is other')
  }
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throwInvalid(`unsafe source.id: ${id}`)
  }
}

function assertSourceId(kind, id) {
  if (kind === 'feature') return assertFeatureId(id)
  if (kind === 'defect') return assertDefectId(id)
  return assertOtherId(id)
}

function assertSourceRelease(release) {
  if (release === null) return
  if (!isReleaseToken(release)) throwInvalid('source.release must be a YY.MM token or null')
}

export function validateSource(source) {
  if (source === null) return null
  assertSourceKeys(source)
  if (!SOURCE_KINDS.includes(source.kind)) {
    throwInvalid('source.kind must be feature, defect, or other')
  }
  assertSourceId(source.kind, source.id)
  assertSourceRelease(source.release)
  return source
}

const presentText = (value) => (typeof value === 'string' && value !== '' ? value : null)

export function resolveIntroductionSource({
  feature,
  release,
  sourceKind,
  sourceId,
  sourceRelease,
  draftSource,
} = {}) {
  if (feature !== 'none') {
    return validateSource({ kind: 'feature', id: feature, release })
  }
  const kind = presentText(sourceKind)
  const id = presentText(sourceId)
  if (kind != null && id == null) {
    throw new Error('sourceId is required when sourceKind is set')
  }
  if (id != null) {
    return validateSource({ kind: kind ?? 'other', id, release: sourceRelease ?? null })
  }
  return draftSource == null ? null : validateSource(draftSource)
}
