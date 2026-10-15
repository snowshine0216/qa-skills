import { SCHEMA, digestValue } from '../evidence/codec.mjs'
import { appendRecord } from '../evidence/records.mjs'
import { assertJsonValue } from '../evidence/values.mjs'
import { actualInstant, meaningful } from '../review/contract.mjs'
import { assertSafeContent, safeId } from '../evidence/safety.mjs'
import { assertSourceReceipts } from './sources.mjs'
import { assertSanitized } from './content.mjs'

export function appendRequest(bundle) {
  return { schema: bundle.schema, id: bundle.id, kind: bundle.kind, expectedRevision: bundle.expectedRevision,
    sourceKey: bundle.sourceKey, actor: bundle.actor, recordedAt: bundle.recordedAt, payload: bundle.snapshot }
}

export function validateBundle(bundle, { allowUnknown = false } = {}) {
  if (!bundle || bundle.schema !== SCHEMA) throw new Error('UNSUPPORTED_SCHEMA')
  safeId(bundle.id)
  if (bundle.disposition !== 'pending-import' || ![bundle.kind, bundle.sourceKey, bundle.actor].every(meaningful) ||
    !actualInstant(bundle.recordedAt) || !bundle.snapshot || typeof bundle.snapshot !== 'object' || Array.isArray(bundle.snapshot)) throw new Error('INVALID_CONTRACT')
  validateAppendIdentity(appendRequest(bundle))
  if (bundle.expectedRevision?.state === 'unknown' && bundle.revision?.state === 'unknown') {
    if (allowUnknown) return null
    throw new Error('LINEAGE_UNVERIFIED')
  }
  if (bundle.expectedRevision !== null && !meaningful(bundle.expectedRevision)) throw new Error('INVALID_CONTRACT')
  if (!bundle.revision) throw new Error('INVALID_CONTRACT')
  const request = appendRequest(bundle)
  validateAppendIdentity(request)
  const history = bundle.expectedRevision === null ? [] : [{ revisionId: bundle.expectedRevision }]
  const intended = appendRecord({ schema: SCHEMA, id: bundle.id, kind: bundle.kind, history }, request).record
  if (bundle.revision.digest !== intended.digest || bundle.revision.requestDigest !== intended.requestDigest) throw new Error('SOURCE_CONFLICT')
  if (digestValue(intended) !== digestValue(bundle.revision)) throw new Error('INTEGRITY_FAILURE')
  return request
}

export function validateOperation(request) {
  if (!request || request.apiVersion !== 'q4-workflow/v1') throw new Error('UNSUPPORTED_SCHEMA')
  assertJsonValue(request)
  assertSafeContent(request)
  assertSanitized(request)
  if (request.permitted !== true) throw new Error('INVALID_CONTRACT')
}

export function validateAppendIdentity(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request) || !request.payload ||
    typeof request.payload !== 'object' || Array.isArray(request.payload)) throw new Error('INVALID_CONTRACT')
  assertSourceReceipts(request.payload)
  if (request.kind === 'fc-work' && request.payload?.workId !== request.id) throw new Error('IDENTITY_CONFLICT')
}
