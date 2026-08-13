import { requireBodyFree } from './bodyFree.mjs'
import { evidenceSha256 } from './evidenceHash.mjs'
import { findEligibleCandidate } from './rosterPolicy.mjs'
import { atOrBeforeCutoff } from './timestamp.mjs'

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

const commentsFor = (evidence, issue, asOf) => (evidence ?? [])
  .filter(isCommentRow)
  .filter((row) => row.issueKey === issue.issueKey
    && row.lifecycleGeneration === issue.lifecycleGeneration
    && atOrBeforeCutoff(row.commentCreatedAt, asOf))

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
  lastProcessedAt: row.commentCreatedAt,
  evidenceRefs: [...member.evidenceRefs, evidenceRef(row)],
})

const addComment = (members, row, rosterPolicy, issue) => {
  const accountId = row.authorAccountId
  if (!accountId || !findEligibleCandidate(rosterPolicy, accountId, row.commentCreatedAt, issue)) {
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

const evidenceStatus = (comments, issue) => {
  if (issue.evidenceComplete === false) return 'unresolved'
  return comments.some((row) => !row.authorAccountId) ? 'unresolved' : 'complete'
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
    processingEvidenceStatus: evidenceStatus(comments, issueContext),
    sourceRevision: issueContext.sourceRevision,
    lifecycleGeneration: issueContext.lifecycleGeneration,
    asOfCutoff: asOf,
    reducerVersion: reducerVersion(),
  })
}
