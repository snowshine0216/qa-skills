// Stall rule (#958) for the phase 2.5 spine review: a changes_required review
// whose non-preserved obligation set equals the previous review's halts
// instead of redispatching the resolver again.
import { recordFailedAttempt } from './stallRule.mjs'
import { stallQuestion } from './stallQuestions.mjs'

export const SPINE_REVIEW_STALL_PHASE = 'phase2_5_spine_review'

export const unresolvedFindingIds = (review) => (review?.findings ?? [])
  .filter((finding) => finding?.verdict !== 'preserved')
  .map((finding) => finding.obligation_id ?? finding.id)
  .filter(Boolean)

export async function assertSpineReviewNotStalled(runDir, review) {
  const reasonCode = 'SPINE_REVIEW_CHANGES_REQUIRED'
  const stall = await recordFailedAttempt({
    runDir, phaseId: SPINE_REVIEW_STALL_PHASE, reasonCode, ids: unresolvedFindingIds(review),
    question: stallQuestion({ phaseId: SPINE_REVIEW_STALL_PHASE, reasonCode }),
  })
  if (stall) throw stall
}
