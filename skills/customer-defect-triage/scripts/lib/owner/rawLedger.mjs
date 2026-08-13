import { requireBodyFree } from './bodyFree.mjs'
import { buildCommentRows } from './commentRows.mjs'
import { buildEventRows } from './eventRows.mjs'

const contextOf = (history) => ({
  candidateCommit: history.candidateCommit,
  candidateTree: history.candidateTree,
  asOfCutoff: history.asOfCutoff,
  observedAt: history.observedAt,
})

const byCommentTime = (left, right) => {
  const leftTs = left.commentCreatedAt == null ? Infinity : Date.parse(left.commentCreatedAt)
  const rightTs = right.commentCreatedAt == null ? Infinity : Date.parse(right.commentCreatedAt)
  return leftTs - rightTs || left.commentId.localeCompare(right.commentId)
}

export const buildRawProcessorLedger = (history) => {
  const context = contextOf(history)
  const issues = history.issues ?? []
  const comments = issues.flatMap((issue) => buildCommentRows(issue, context, history.policy))
    .toSorted(byCommentTime)
  const events = issues.flatMap((issue) => buildEventRows(issue, context))
  return requireBodyFree([...comments, ...events])
}
