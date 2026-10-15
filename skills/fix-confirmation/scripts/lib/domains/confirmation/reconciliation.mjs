import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { failedResponse } from './failure.mjs'

export async function invocationFailure(error, { input, store, state, saved, pending }) {
  const conflict = ['STALE_REVISION', 'SOURCE_CONFLICT', 'STORE_BUSY', 'IDENTITY_CONFLICT'].includes(error.message)
  let current = saved
  if (conflict || pending) {
    try { current = await store.read(state?.workId ?? input.resume?.workId ?? input.workId ?? 'work-' + digestValue(input.sourceKey)) }
    catch { /* The verified last checkpoint remains the recovery boundary. */ }
  }
  const committed = pending && current?.revisionId === pending.revision.revisionId && current?.digest === pending.revision.digest
  const result = failedResponse(error, { state: committed ? current.snapshot : state ?? current?.snapshot, saved: current, pending: committed ? null : pending,
    exitCode: !input.resume && error.message === 'SOURCE_CONFLICT' ? 1 : 3 })
  const response = committed ? { ...result, save: current.receipt, verdict: current.snapshot.verdict } : result
  return conflict ? { ...response, reconciliation: { required: true, reason: error.message,
    expectedRevision: pending?.expectedRevision ?? input.resume?.revisionId ?? null,
    currentRevision: current?.revisionId ?? null, currentDigest: current?.digest ?? null } } : response
}
