import { digestValue } from '../evidence/codec.mjs'

export function assertLineage(bundle, current) {
  if (!current) {
    if (bundle.expectedRevision !== null) throw new Error('MISSING_PREDECESSOR')
    return
  }
  if (current.id !== bundle.id || current.kind !== bundle.kind) throw new Error('IDENTITY_CONFLICT')
  const replay = current.history.find(record => record.sourceKey === bundle.sourceKey)
  if (replay) {
    if (replay.requestDigest !== bundle.revision.requestDigest) throw new Error('SOURCE_CONFLICT')
    if (replay.envelopeDigest !== bundle.revision.envelopeDigest) throw new Error('INTEGRITY_FAILURE')
    return
  }
  if (bundle.kind === 'fc-work' && ['target', 'scope', 'checks', 'symptom', 'expectedBehavior'].some(key =>
    digestValue(current.snapshot[key] ?? null) !== digestValue(bundle.snapshot[key] ?? null))) throw new Error('RELATED_WORK_REQUIRED')
  if (current.revisionId !== bundle.expectedRevision) throw new Error('STALE_REVISION')
}
