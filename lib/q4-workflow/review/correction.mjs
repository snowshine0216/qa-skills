import { digestValue } from '../evidence/codec.mjs'
import { projectReview, isReviewRecord } from './projection.mjs'
import { assertExactResult, validateCorrection } from './contract.mjs'
import { inspectEvidence, inspectReviewedHistory } from './integrity.mjs'
import { replayRecord } from './replay.mjs'
import { reviewFailure } from './failure.mjs'

export async function appendEvidenceCorrection(request, { store, normalizeCorrection, evidenceReader, confirmationPolicy } = {}) {
  try {
    validateCorrection(request)
    if (!store?.read || !store?.append) throw new Error('MISSING_DEPENDENCY')
    const supplied = structuredClone(request)
    const saved = await store.read(supplied.id)
    if (!saved) throw new Error('RECORD_NOT_FOUND')
    const result = saved.history.findLast(record => !isReviewRecord(record))
    const replay = replayRecord(saved, supplied)
    if (replay) return { ...projectReview(saved.history, { integrity: await inspectReviewedHistory(saved.history, evidenceReader, confirmationPolicy) }),
      save: { ...saved.receipt, replay: true }, replayedEventRevisionId: replay.revisionId }
    assertExactResult(supplied, saved, result)
    if (saved.kind === 'fc-work' && !normalizeCorrection) throw new Error('MISSING_DEPENDENCY')
    const candidate = { ...result.snapshot, ...supplied.changes, review: { state: 'pending' } }
    const normalized = normalizeCorrection ? await normalizeCorrection(structuredClone(result.snapshot), candidate) : candidate
    const correction = { type: 'correction', ...supplied, predecessorResult: result.revisionId,
      requestDigest: digestValue(supplied) }
    const committed = await store.append({ id: supplied.id, kind: saved.kind, expectedRevision: supplied.expectedRevision,
      sourceKey: supplied.sourceKey, actor: supplied.actor, recordedAt: supplied.recordedAt,
      payload: { ...normalized, correction } })
    return { ...projectReview(committed.history, { integrity: await inspectEvidence(committed.snapshot, evidenceReader, confirmationPolicy) }), save: committed.receipt }
  } catch (error) { return reviewFailure(error) }
}
