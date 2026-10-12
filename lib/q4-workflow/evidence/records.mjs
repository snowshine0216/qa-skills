import { SCHEMA, digestValue } from './codec.mjs'
import { assertJsonValue } from './values.mjs'
import { assertSafeContent, safeId } from './safety.mjs'

export function validateDocument(document, id) {
  if (document.schema !== SCHEMA) throw new Error('UNSUPPORTED_SCHEMA')
  if (document.id !== id || !Array.isArray(document.history)) throw new Error('IDENTITY_CONFLICT')
  let predecessor = null
  for (const record of document.history) {
    if (record.id !== id || record.schema !== SCHEMA || record.kind !== document.kind ||
      record.digest !== digestValue(record.snapshot) || record.predecessor !== predecessor ||
      record.envelopeDigest !== digestValue({ ...record, envelopeDigest: null })) throw new Error('INTEGRITY_FAILURE')
    predecessor = record.revisionId
  }
  return document
}

export function appendRecord(document, request) {
  const { id, kind, expectedRevision, sourceKey, payload, actor, recordedAt } = request
  safeId(id)
  if (request.schema && request.schema !== SCHEMA) throw new Error('UNSUPPORTED_SCHEMA')
  if (!kind || !sourceKey || !actor || !/T.*(?:Z|[+-]\d\d:\d\d)$/.test(recordedAt) ||
    !Number.isFinite(Date.parse(recordedAt))) throw new Error('INVALID_CONTRACT')
  assertJsonValue({ sourceKey, actor, recordedAt, payload })
  assertSafeContent({ sourceKey, actor, recordedAt, payload })
  const current = document ?? { schema: SCHEMA, id, kind, history: [] }
  if (current.kind !== kind) throw new Error('IDENTITY_CONFLICT')
  const requestDigest = digestValue({ id, kind, sourceKey, payload, actor, recordedAt })
  const replay = current.history.find(item => item.sourceKey === sourceKey)
  if (replay && replay.requestDigest !== requestDigest) throw new Error('SOURCE_CONFLICT')
  if (replay) return { document: current, record: replay, replay: true }
  const previous = current.history.at(-1)
  if ((previous?.revisionId ?? null) !== expectedRevision) throw new Error('STALE_REVISION')
  const digest = digestValue(payload)
  const envelope = { schema: SCHEMA, id, kind, revisionId: 'revision-' + requestDigest,
    predecessor: previous?.revisionId ?? null, sourceKey, actor, recordedAt, digest, requestDigest,
    snapshot: payload, envelopeDigest: null }
  const record = { ...envelope, envelopeDigest: digestValue(envelope) }
  return { document: { ...current, history: [...current.history, record] }, record, replay: false }
}
