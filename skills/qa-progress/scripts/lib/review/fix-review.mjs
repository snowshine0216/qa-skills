import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { HUMAN_REVIEW, OWNERS, PRODUCT_BUG_RULE, REVIEW_SECONDS_SOURCE, assertRecorderEvent } from '../recorder/contract.mjs'
import { planRecorderEvent, taskIndexName } from '../recorder/plan.mjs'
import { readIndexed } from '../ledger/index.mjs'
import { assertStarted, pendingImport, readTaskEvents, saveRecorderEvent } from '../operations/record.mjs'
import { currentCandidateOf, reviewHeadOf } from './review-card.mjs'

// review-fix (spec R-T11-06, ADR-0039 §2; G1: the only writer of `human-review`).
// It records the owner's own answer to the review card, bound to the task's current
// candidate revision and to the review revision it corrects. Nothing is defaulted.
// `sourceRef` points back to where the owner gave the answer (R4 Q1).
const INPUT_KEYS = ['now', 'actor', 'owner', 'taskKey', 'candidateRevision', 'expectedRevision', 'reviewer', 'verdict',
  'rootCause', 'fixQuality', 'reviewSeconds', 'sourceRef', 'note']
const OPERATION = 'review-fix'
// R4 Q1: the one reviewer identity the owner configured on the review machine (env, else the local .env).
export const APPROVED_REVIEWER_KEY = 'QA_PROGRESS_APPROVED_REVIEWER'

export async function reviewFix(input, { store, approvedReviewer }) {
  const review = withChecklistRule(assertRecorderEvent(answerEvent(input)))
  await assertStarted(store, review)
  const records = await readIndexed(store, taskIndexName(review.owner, review.taskKey))
  assertHumanReviewer(review, records, approvedReviewer)
  assertCurrent(review, records.map(record => record.snapshot))
  try {
    const save = await saveRecorderEvent(store, review)
    const events = await readTaskEvents(store, review.owner, review.taskKey)
    return { apiVersion: 'qa-progress/v1', operation: OPERATION, exitCode: 0, save,
      review: reviewHeadOf(events, review.candidateRevision) }
  } catch (error) { return pendingImport(review, error, OPERATION) }
}

// Correcting revision n appends revision n + 1; the first review expects none.
function answerEvent(input) {
  if (!Object.keys(input ?? {}).every(key => INPUT_KEYS.includes(key))) throw new Error('INVALID_REQUEST')
  const revision = Number.isInteger(input.expectedRevision) ? input.expectedRevision + 1 : 1
  return { ...input, kind: HUMAN_REVIEW, eventId: `review:${input.candidateRevision}:${revision}`, revision,
    reviewSecondsSource: REVIEW_SECONDS_SOURCE }
}

// Checklist step 8: a fix-jobs candidate is always an agent test change, so a
// product_bug root cause makes its fix quality wrong; the owner's answer is kept.
function withChecklistRule(answer) {
  if (answer.rootCause !== 'product_bug') return answer
  return { ...answer, fixQuality: 'wrong', fixQualityRule: PRODUCT_BUG_RULE, answeredFixQuality: answer.fixQuality }
}

// The fix agent records the task's other events, so neither its actors nor an owner
// skill can be the reviewer; whoever records the answer must be the reviewer, and the
// reviewer must be the one the owner approved. This proves policy, not identity.
function assertHumanReviewer(review, records, approvedReviewer) {
  const agentActors = records.filter(record => record.snapshot.kind !== HUMAN_REVIEW).map(record => record.history[0].actor)
  const { actor, reviewer } = review
  const isApproved = Boolean(approvedReviewer) && reviewer === approvedReviewer
  if (actor !== reviewer || !isApproved || isAnyOf(reviewer, [...OWNERS, ...agentActors])) {
    throw new Error('HUMAN_REVIEWER_REQUIRED')
  }
}

// Agent and owner-skill names are excluded whatever their case.
const isAnyOf = (name, names) => names.some(other => other.toLowerCase() === name.toLowerCase())

// Only the current candidate and the current review revision can be answered;
// re-sending the saved answer unchanged is a replay.
function assertCurrent(review, events) {
  if (review.candidateRevision !== currentCandidateOf(events)?.candidateRevision) throw new Error('STALE_REVISION')
  const head = reviewHeadOf(events, review.candidateRevision)
  if (head && digestValue(head) === digestValue(planRecorderEvent(review).payload)) return
  if ((head?.revision ?? null) !== review.expectedRevision) throw new Error('STALE_REVISION')
}
