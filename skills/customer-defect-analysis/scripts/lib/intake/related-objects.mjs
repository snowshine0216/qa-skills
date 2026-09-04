import { isSubstantiveEvidenceValue } from '../causation/evidence-values.mjs'
import { extractAppObjectIds, extractDocumentIds } from './reconstruction-fingerprint.mjs'

const BODY_FIELDS = Object.freeze(['source', 'summary', 'descriptionText'])

export function extractNamedObjectIds(text) {
  return unique([
    ...extractDocumentIds(text),
    ...extractAppObjectIds(text),
  ]).sort()
}

export function validateRelatedObjectSnapshots({ ids, snapshotsById } = {}) {
  const namedIds = Array.isArray(ids) ? ids : []
  const errors = namedIds.flatMap((id) => snapshotErrors(id, snapshotsById?.[id]))
  return { valid: errors.length === 0, errors }
}

function snapshotErrors(id, snapshot) {
  const matchingId = isRecord(snapshot)
    && normalizeId(snapshot.id) === normalizeId(id)
    && isSubstantiveEvidenceValue(snapshot.id)
  const hasBody = BODY_FIELDS.some((field) => isSubstantiveEvidenceValue(snapshot?.[field]))
  if (matchingId && hasBody) return []
  return [`named object id ${id} requires ticket/related-objects/${id}.json`]
}

function normalizeId(value) {
  return typeof value === 'string' && value.trim() ? value.trim().toUpperCase() : null
}

function unique(values) {
  return [...new Set(values)]
}

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
