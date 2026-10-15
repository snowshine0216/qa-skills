import { selectHistory } from './history.mjs'
import { replayRecord } from './replay.mjs'
import { digestValue } from '../evidence/codec.mjs'
import { projectReview, isReviewRecord } from './projection.mjs'
import { validateReview, assertExactResult } from './contract.mjs'
import { inspectReviewedHistory } from './integrity.mjs'
import { reviewFailure } from './failure.mjs'

export async function readReviewedEvidence(id, { store, revision, cutoff, evidenceReader, confirmationPolicy } = {}) {
  try {
    if (!store?.read) throw new Error('MISSING_DEPENDENCY')
    const saved = await store.read(id, { revision })
    if (!saved) throw new Error('RECORD_NOT_FOUND')
    const records = selectHistory(saved, { revision, cutoff })
    const result = records.findLast(record => !isReviewRecord(record))
    const integrity = await inspectReviewedHistory(records, evidenceReader, confirmationPolicy)
    return { ...projectReview(records, { historical: Boolean(revision || cutoff), integrity }),
      asOf: cutoff ?? records.at(-1).recordedAt, save: { ...saved.receipt, revisionId: records.at(-1).revisionId, digest: records.at(-1).digest } }
  } catch (error) { return reviewFailure(error) }
}

export async function reviewExactRevision(request, { store, evidenceReader, confirmationPolicy } = {}) {
  try {
    validateReview(request)
    if (!store?.read || !store?.append) throw new Error('MISSING_DEPENDENCY')
    const supplied = structuredClone(request)
    const saved = await store.read(supplied.id)
    if (!saved) throw new Error('RECORD_NOT_FOUND')
    const result = saved.history.findLast(record => !isReviewRecord(record))
    const replay = replayRecord(saved, supplied)
    if (replay) return { ...projectReview(saved.history, { integrity: await inspectReviewedHistory(saved.history, evidenceReader, confirmationPolicy) }),
      save: { ...saved.receipt, replay: true }, replayedEventRevisionId: replay.revisionId }
    assertExactResult(supplied, saved, result)
    const integrity = await inspectReviewedHistory(saved.history, evidenceReader, confirmationPolicy)
    if (!integrity.reviewable) throw new Error('STALE_EVIDENCE')
    const eventInput = supplied.reason === null ? Object.fromEntries(Object.entries(supplied).filter(([key]) => key !== 'reason')) : supplied
    const event = { ...eventInput, type: 'review', evidenceReadback: integrity.bindings, requestDigest: digestValue(supplied) }
    const committed = await store.append({ id: supplied.id, kind: saved.kind, expectedRevision: supplied.expectedRevision,
      sourceKey: supplied.sourceKey, actor: supplied.reviewer, recordedAt: supplied.reviewedAt,
      payload: { ...saved.snapshot, reviewOperation: event } })
    return { ...projectReview(committed.history, { integrity }), save: committed.receipt }
  } catch (error) { return reviewFailure(error) }
}
