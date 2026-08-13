import { requireBodyFree } from './bodyFree.mjs'
import { evidenceSha256 } from './evidenceHash.mjs'
import { rosterEligibilityAt } from './rosterPolicy.mjs'
import { atOrBeforeCutoff, notAfter, toRfc3339Z } from './timestamp.mjs'

export const REDUCER_ID = 'customer-defect-triage/processed-by/v1'

export const reducerVersion = () => evidenceSha256({
  schemaVersion: REDUCER_ID,
  reason: 'roster_comment',
})

const requireApproved = (rosterPolicy) => {
  if (!rosterPolicy?.approved) {
    throw new Error('No final reduction before a valid roster approval')
  }
  return rosterPolicy
}

const isCommentRow = (row) => row?.schemaVersion === 'customer-defect-triage/comment-processor-ledger/v1'

const byCommentInstant = (left, right) => {
  const leftTs = toRfc3339Z(left.commentCreatedAt ?? left.observedAt) ?? ''
  const rightTs = toRfc3339Z(right.commentCreatedAt ?? right.observedAt) ?? ''
  return leftTs.localeCompare(rightTs) || String(left.commentId).localeCompare(String(right.commentId))
}

const commentsFor = (evidence, issue, asOf) => (evidence ?? [])
  .filter(isCommentRow)
  .filter((row) => row.issueKey === issue.issueKey
    && row.lifecycleGeneration === issue.lifecycleGeneration
    && atOrBeforeCutoff(row.commentCreatedAt, asOf))
  .toSorted(byCommentInstant)

const minInstant = (left, right) => !left || (right && notAfter(right, left)) ? right : left
const maxInstant = (left, right) => !left || (right && notAfter(left, right)) ? right : left

const evidenceRef = (row) => ({
  commentId: row.commentId,
  evidenceSha256: row.evidenceSha256,
  observedAt: row.commentCreatedAt,
})

const newMember = (accountId, row, rosterPolicy) => ({
  accountId,
  firstProcessedAt: row.commentCreatedAt,
  lastProcessedAt: row.commentCreatedAt,
  reasons: ['roster_comment'],
  evidenceRefs: [evidenceRef(row)],
  rosterPolicyVersion: rosterPolicy.rosterPolicyVersion,
  rosterPolicyHash: rosterPolicy.rosterPolicyHash,
})

const extendMember = (member, row) => ({
  ...member,
  firstProcessedAt: minInstant(member.firstProcessedAt, row.commentCreatedAt),
  lastProcessedAt: maxInstant(member.lastProcessedAt, row.commentCreatedAt),
  evidenceRefs: [...member.evidenceRefs, evidenceRef(row)].toSorted(byCommentInstant),
})

const matchingCandidate = (rosterPolicy, accountId) =>
  (rosterPolicy.candidates ?? []).find((row) => row.accountId === accountId)

const addComment = (members, row, rosterPolicy, issue) => {
  const accountId = row.authorAccountId
  const candidate = matchingCandidate(rosterPolicy, accountId)
  if (!accountId || rosterEligibilityAt(candidate, row.commentCreatedAt, issue) !== 'eligible') {
    return members
  }
  const existing = members[accountId]
  return {
    ...members,
    [accountId]: existing ? extendMember(existing, row) : newMember(accountId, row, rosterPolicy),
  }
}

const byFirstThenAccount = (left, right) => left.firstProcessedAt.localeCompare(right.firstProcessedAt)
  || left.accountId.localeCompare(right.accountId)

const restrictionUnevaluable = (comments, rosterPolicy, issue) => comments.some((row) => {
  const candidate = matchingCandidate(rosterPolicy, row.authorAccountId)
  return candidate && rosterEligibilityAt(candidate, row.commentCreatedAt, issue) === 'unevaluable'
})

const evidenceStatus = (comments, issue, rosterPolicy) => {
  if (issue.evidenceComplete === false) return 'unresolved'
  if (comments.some((row) => !row.authorAccountId)) return 'unresolved'
  return restrictionUnevaluable(comments, rosterPolicy, issue) ? 'unresolved' : 'complete'
}

export const deriveProcessedBy = ({ evidence, rosterPolicy, issueContext, asOf }) => {
  const approved = requireApproved(rosterPolicy)
  const comments = commentsFor(evidence, issueContext, asOf)
  const processedBy = Object.values(comments.reduce(
    (members, row) => addComment(members, row, approved, issueContext),
    {},
  )).toSorted(byFirstThenAccount)
  return requireBodyFree({
    processedBy,
    processingEvidenceStatus: evidenceStatus(comments, issueContext, approved),
    sourceRevision: issueContext.sourceRevision,
    lifecycleGeneration: issueContext.lifecycleGeneration,
    asOfCutoff: asOf,
    reducerVersion: reducerVersion(),
  })
}
