import { collectCommentAuthorFacts } from '../comment-author-facts.mjs'
import { evidenceSha256 } from './evidenceHash.mjs'
import { atOrBeforeCutoff, toRfc3339Z } from './timestamp.mjs'

const authorState = (fact) => typeof fact.authorAccountId === 'string' && fact.authorAccountId
  && typeof fact.authorAccountType === 'string' && fact.authorAccountType
  ? {
    authorAccountId: fact.authorAccountId,
    authorAccountType: fact.authorAccountType,
    authorMissingState: null,
  }
  : {
    authorAccountId: null,
    authorAccountType: null,
    authorMissingState: 'missing',
  }

const commentEvidence = (row) => ({
  issueKey: row.issueKey,
  lifecycleGeneration: row.lifecycleGeneration,
  commentId: row.commentId,
  commentCreatedAt: row.commentCreatedAt,
  authorAccountId: row.authorAccountId,
  authorAccountType: row.authorAccountType,
  authorMissingState: row.authorMissingState,
  sourceRevision: row.sourceRevision,
  sourcePolicyVersion: row.sourcePolicyVersion,
  redactionProfileVersion: row.redactionProfileVersion,
  asOfCutoff: row.asOfCutoff,
})

const commentRow = (fact, context) => {
  const row = {
    schemaVersion: 'customer-defect-triage/comment-processor-ledger/v1',
    candidateCommit: context.candidateCommit,
    candidateTree: context.candidateTree,
    issueKey: fact.issueKey,
    lifecycleGeneration: fact.lifecycleGeneration,
    commentId: fact.commentId,
    commentCreatedAt: toRfc3339Z(fact.commentCreatedAt),
    ...authorState(fact),
    sourceRevision: fact.sourceRevision,
    sourcePolicyVersion: fact.sourcePolicyVersion,
    redactionProfileVersion: fact.redactionProfileVersion,
    asOfCutoff: fact.asOfCutoff,
    observedAt: toRfc3339Z(fact.commentCreatedAt) ?? toRfc3339Z(context.observedAt),
  }
  return { ...row, evidenceSha256: evidenceSha256(commentEvidence(row)) }
}

export const buildCommentRows = (issue, context, policy) => collectCommentAuthorFacts({
  sourceRecord: {
    issueKey: issue.issueKey,
    sourceRevision: issue.sourceRevision,
    sourcePolicyVersion: issue.sourcePolicyVersion,
    redactionProfileVersion: issue.redactionProfileVersion,
    comments: (issue.comments ?? []).filter((item) => atOrBeforeCutoff(item.created, context.asOfCutoff)),
  },
  lifecycleGeneration: issue.lifecycleGeneration,
  asOfCutoff: context.asOfCutoff,
  policy,
}).map((fact) => commentRow(fact, context))
