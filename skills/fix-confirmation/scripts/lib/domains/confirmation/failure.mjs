import { SCHEMA } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const CODES = ['UNSAFE_CONTENT', 'UNSAFE_ID', 'UNSAFE_ROOT', 'UNSAFE_SYMLINK', 'MANAGED_ROOT', 'UNSUPPORTED_SCHEMA',
  'INVALID_CONTRACT', 'SOURCE_CONFLICT', 'STALE_REVISION', 'STORE_BUSY', 'INTEGRITY_FAILURE', 'INVALID_SOURCE_RECEIPT',
  'INVALID_OBSERVATION', 'REVISION_NOT_FOUND', 'IDENTITY_CONFLICT', 'READBACK_FAILURE']
export const errorCode = error => CODES.includes(error?.message) ? error.message : 'EXECUTION_OR_STORE_FAILURE'

export function failedResponse(error, { exitCode = 3, state = null, saved = null, pending = null } = {}) {
  const safeCode = errorCode(error)
  return { apiVersion: 'q4-workflow/v1', exitCode, error: safeCode,
    workId: state?.workId ?? null, attemptId: state?.attemptId ?? null, revisionId: saved?.revisionId ?? null,
    lifecycle: pending?.payload?.lifecycle ?? state?.lifecycle ?? 'not-started', verdict: pending?.payload?.verdict ?? null,
    review: { state: 'pending' }, save: { status: pending ? 'unsaved' : 'not-saved', verified: false },
    ...(pending ? { export: { schema: SCHEMA, disposition: 'pending-import', id: state.workId,
      kind: 'fc-work', expectedRevision: pending.expectedRevision, sourceKey: pending.sourceKey,
      actor: pending.actor, recordedAt: pending.recordedAt, revision: pending.revision, snapshot: pending.payload } } : {}),
    checkpoint: saved ? { revisionId: saved.revisionId, digest: saved.digest, save: saved.receipt, lifecycle: saved.snapshot.lifecycle,
      outstandingChecks: saved.snapshot.outstandingChecks, completedChecks: saved.snapshot.observations?.map(item => item.checkId) ?? [] } : null,
    gaps: [safeCode], nextAction: 'Reconcile prerequisites, source or persistence failure before continuing' }
}
