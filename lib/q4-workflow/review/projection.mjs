export const isReviewRecord = record => record.snapshot.reviewOperation?.type === 'review' &&
  record.sourceKey === record.snapshot.reviewOperation.sourceKey

export function projectReview(records, { historical = false, integrity = { valid: true, issues: [] } } = {}) {
  const result = records.findLast(record => !isReviewRecord(record))
  if (!result) throw new Error('RESULT_NOT_FOUND')
  const events = records.filter(isReviewRecord).map(record => record.snapshot.reviewOperation)
  const event = events.findLast(item => item.revisionId === result.revisionId && item.digest === result.digest)
  const review = event ? { ...event, state: ({ accept: 'accepted', correct: 'correction-requested', reject: 'rejected', defer: 'pending' })[event.action] } : { state: 'pending' }
  const state = review.state === 'accepted' && (!integrity.reviewable || (result.snapshot.verdict === 'confirmed' && !integrity.valid)) && !historical ? 'stale' : review.state
  return { apiVersion: 'q4-workflow/v1', exitCode: 0, status: 'saved', id: result.id,
    headRevisionId: records.at(-1).revisionId, resultRevisionId: result.revisionId, digest: result.digest,
    snapshot: structuredClone(result.snapshot), verdict: result.snapshot.verdict ?? null,
    review: { ...review, state, ...(event?.action === 'defer' ? { disposition: 'deferred',
      revisit: event.revisitAt ? { state: 'known', value: event.revisitAt } : { state: 'unknown', reason: 'No revisit time supplied' } } : {}) }, historical, integrity, verificationGaps: integrity.verificationGaps ?? [],
    verifiedConfirmation: state === 'accepted' && integrity.valid && integrity.confirmationProven === true && result.snapshot.verdict === 'confirmed',
    reviewHistory: events.map(item => ({ ...item, current: item === event,
      staleForCurrent: item.revisionId !== result.revisionId || item.digest !== result.digest })) }
}
