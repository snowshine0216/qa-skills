import { digestValue } from '../evidence/codec.mjs'

export function replayFor(previous, request) {
  const replay = previous?.history.find(record => record.sourceKey === request.sourceKey)
  if (replay && replay.snapshot.operationDigest !== digestValue(request)) throw new Error('SOURCE_CONFLICT')
  return replay
}
export function assertContinuation(previous, request) {
  if (previous && (previous.kind !== 'risk-checkin' || previous.snapshot.concernRef.id !== request.concernRef.id)) throw new Error('IDENTITY_CONFLICT')
  if ((previous?.revisionId ?? null) !== request.expectedRevision) throw new Error('STALE_REVISION')
  if (previous && digestValue(previous.snapshot.concernRef) !== digestValue(request.concernRef) &&
    (!request.reconciliation || request.reconciliation.previousConcernRefDigest !== digestValue(previous.snapshot.concernRef) ||
      !request.reconciliation.source?.trim() || !request.reconciliation.reason?.trim())) throw new Error('STALE_REVISION')
  if (request.resume && (!previous || request.resume.revisionId !== previous.revisionId || request.resume.digest !== previous.digest)) throw new Error('STALE_REVISION')
}
