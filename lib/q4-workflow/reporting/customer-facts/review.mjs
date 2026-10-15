import { actualInstant } from '../../review/contract.mjs'
import { requireReport } from '../shared/contract.mjs'

export const sameInstant = (left, right) => actualInstant(left) && actualInstant(right) && Date.parse(left) === Date.parse(right)

export function validateSourceReviewClaims(review, read) {
  const sourceEvent = review.type === 'review' &&
    (review.id === read.id || review.revisionId === read.resultRevisionId || review.digest === read.digest)
  if (!sourceEvent) return
  const expected = { id: read.id, revisionId: read.resultRevisionId, digest: read.digest,
    action: read.review.action, state: read.review.state, reviewer: read.review.reviewer }
  requireReport(Object.entries(expected).every(([key, value]) => !Object.hasOwn(review, key) || review[key] === value) &&
    (!Object.hasOwn(review, 'reviewedAt') || sameInstant(review.reviewedAt, read.review.reviewedAt)), 'INVALID_CUSTOMER_METRIC_BINDING')
}
