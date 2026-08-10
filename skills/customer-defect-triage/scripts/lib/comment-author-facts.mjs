import { classifyAuthor } from './author-kind.mjs'

const presentAccountId = (author) => typeof author?.accountId === 'string' && author.accountId
  ? author.accountId
  : null

const requireText = (value, message) => {
  if (typeof value !== 'string' || !value) throw new Error(message)
  return value
}

const timestampValue = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value))
  ? value
  : null

const commentFact = ({ comment, sourceRecord, lifecycleGeneration, asOfCutoff, policy }) => {
  const commentId = requireText(comment?.id, 'comment author facts require a comment ID')
  const authorAccountId = presentAccountId(comment.author)
  const authorAccountType = typeof comment.author?.accountType === 'string'
    ? comment.author.accountType
    : null
  const author = { accountId: authorAccountId, accountType: authorAccountType }
  return {
    schemaVersion: 'customer-defect-triage/comment-author-fact/v1',
    issueKey: sourceRecord.issueKey,
    lifecycleGeneration,
    commentId,
    commentCreatedAt: timestampValue(comment.created),
    commentUpdatedAt: timestampValue(comment.updated),
    sourceKind: 'jira_comment',
    authorAccountId,
    authorAccountType,
    identityStatus: authorAccountId ? 'present' : 'missing',
    authorKind: classifyAuthor(author, policy),
    sourceRevision: sourceRecord.sourceRevision ?? null,
    sourcePolicyVersion: sourceRecord.sourcePolicyVersion ?? null,
    redactionProfileVersion: sourceRecord.redactionProfileVersion ?? null,
    asOfCutoff,
    derivationReason: 'comment_author_observed',
  }
}

const compareText = (left, right) => left === right ? 0 : left < right ? -1 : 1

const chronologicalOrder = (left, right) => {
  const leftTimestamp = left.commentCreatedAt == null ? Infinity : Date.parse(left.commentCreatedAt)
  const rightTimestamp = right.commentCreatedAt == null ? Infinity : Date.parse(right.commentCreatedAt)
  return leftTimestamp - rightTimestamp || compareText(left.commentId, right.commentId) ||
    compareText(left.authorAccountId ?? '', right.authorAccountId ?? '')
}

const validLifecycleGeneration = (value) => Number.isInteger(value) && value > 0

export const collectCommentAuthorFacts = ({ sourceRecord, lifecycleGeneration, asOfCutoff, policy }) => {
  requireText(sourceRecord?.issueKey, 'comment author facts require an issue key')
  if (!validLifecycleGeneration(lifecycleGeneration)) throw new Error('comment author facts require a lifecycle generation')
  requireText(asOfCutoff, 'comment author facts require an as-of cutoff')
  if (!Array.isArray(sourceRecord.comments)) throw new Error('comment author facts require comment records')
  return sourceRecord.comments
    .map((comment) => commentFact({ comment, sourceRecord, lifecycleGeneration, asOfCutoff, policy }))
    .toSorted(chronologicalOrder)
}
