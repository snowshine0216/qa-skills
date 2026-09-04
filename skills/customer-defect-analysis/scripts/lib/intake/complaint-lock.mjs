import { isSubstantiveEvidenceValue } from '../causation/evidence-values.mjs'
import { isTicketLocator } from './complaint-contract.mjs'

const TOP_LEVEL_KEYS = Object.freeze(['schemaVersion', 'primary', 'secondary'])
const NARRATIVE_KEYS = Object.freeze(['surface', 'objectKind', 'objectId', 'symptom', 'evidence'])
const SURFACES = Object.freeze(['authoring', 'consumption'])
const OBJECT_KINDS = Object.freeze(['grid', 'field-group', 'visualization', 'other', 'unknown'])
const OBJECT_ID = /^[0-9a-f]+$/i

export function validateComplaintLock(lock) {
  if (!isRecord(lock) || !hasOnlyKeys(lock, TOP_LEVEL_KEYS) || lock.schemaVersion !== 1) {
    return { valid: false, errors: ['complaint lock must be schemaVersion 1 with primary and secondary'] }
  }
  const errors = [
    ...narrativeErrors('primary', lock.primary, false),
    ...secondaryErrors(lock.primary, lock.secondary),
  ]
  return { valid: errors.length === 0, errors }
}

export function lockResolvesSplit(lock, split) {
  if (!split?.split) return true
  if (!validateComplaintLock(lock).valid) return false
  return surfaceResolved(lock, split)
    && kindResolved(lock, split)
    && objectIdsResolved(lock, split)
}

function secondaryErrors(primary, secondary) {
  if (!Array.isArray(secondary)) return ['secondary must be an array']
  const duplicates = secondary.some((entry) => sameNarrative(primary, entry))
  return [
    ...secondary.flatMap((entry, index) => narrativeErrors(`secondary[${index}]`, entry, true)),
    ...(duplicates ? ['secondary entries must not duplicate the primary complaint'] : []),
  ]
}

function narrativeErrors(label, value, allowRelatedOnly) {
  if (!isRecord(value) || !hasOnlyKeys(value, NARRATIVE_KEYS)) {
    return [`${label} must have surface, objectKind, objectId, symptom, and evidence`]
  }
  return [
    ...(SURFACES.includes(value.surface) ? [] : [`${label}.surface must be authoring or consumption`]),
    ...(OBJECT_KINDS.includes(value.objectKind) ? [] : [`${label}.objectKind must be one of ${OBJECT_KINDS.join(', ')}`]),
    ...(validObjectId(value.objectId) ? [] : [`${label}.objectId must be null or nonempty hex`]),
    ...(isSubstantiveEvidenceValue(value.symptom) ? [] : [`${label}.symptom must be a substantive string`]),
    ...evidenceErrors(label, value.evidence, allowRelatedOnly),
  ]
}

function evidenceErrors(label, evidence, allowRelatedOnly) {
  if (!Array.isArray(evidence) || evidence.length === 0 || evidence.some((entry) => !isTicketLocator(entry))) {
    return [`${label}.evidence must be a nonempty array of ticket/ locators`]
  }
  if (allowRelatedOnly || evidence.some(isOriginalTicketLocator)) return []
  return ['primary.evidence must include original ticket/ locators that are not under ticket/related/ or ticket/related-objects/']
}

function surfaceResolved(lock, split) {
  if (!split.surfaces?.authoring || !split.surfaces?.consumption) return true
  const primary = lock.primary.surface
  if (!SURFACES.includes(primary)) return false
  const other = primary === 'authoring' ? 'consumption' : 'authoring'
  return lock.secondary.some((entry) => entry.surface === other)
}

function kindResolved(lock, split) {
  if (!split.objectKinds?.grid || !split.objectKinds?.fieldGroup) return true
  const primary = lock.primary.objectKind
  if (primary !== 'grid' && primary !== 'field-group') return false
  const other = primary === 'grid' ? 'field-group' : 'grid'
  return lock.secondary.some((entry) => entry.objectKind === other)
}

function objectIdsResolved(lock, split) {
  const expected = new Set((split.objectIds ?? []).map(normalizeId).filter(Boolean))
  if (expected.size < 2) return true
  const named = [lock.primary, ...lock.secondary]
    .map((entry) => normalizeId(entry.objectId))
    .filter((id) => expected.has(id))
  return new Set(named).size >= 2
}

function sameNarrative(left, right) {
  return stableNarrative(left) === stableNarrative(right)
}

function stableNarrative(value) {
  return JSON.stringify({
    surface: value?.surface,
    objectKind: value?.objectKind,
    objectId: normalizeId(value?.objectId),
    symptom: normalizeSymptom(value?.symptom),
  })
}

function isOriginalTicketLocator(value) {
  return isTicketLocator(value)
    && !value.startsWith('ticket/related/')
    && !value.startsWith('ticket/related-objects/')
}

function validObjectId(value) {
  return value === null || (typeof value === 'string' && OBJECT_ID.test(value))
}

function normalizeId(value) {
  return typeof value === 'string' && OBJECT_ID.test(value) ? value.toUpperCase() : null
}

function normalizeSymptom(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : ''
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function hasOnlyKeys(value, keys) {
  const actual = Object.keys(value)
  return actual.length === keys.length && actual.every((key) => keys.includes(key))
}
