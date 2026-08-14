import { NO_COMMENTS } from './constants.mjs'

export const latestCommentOf = (row) => {
  const comment = row?.latestComment
  if (comment?.excerpt || comment?.authorDisplayName || comment?.at) {
    return Object.freeze({
      excerpt: comment.excerpt ?? null,
      authorDisplayName: comment.authorDisplayName ?? comment.author ?? null,
      at: comment.at ?? null,
    })
  }
  return Object.freeze({ copy: NO_COMMENTS, createdAt: row?.createdAt ?? null })
}

export const proposalCopy = (row) => {
  if (row?.disposition === 'accepted' && row?.proposedQePOC) {
    const name = row.proposedQePOC.displayName ?? row.proposedQePOC.accountId
    const pct = row.proposalConfidence == null ? null : Math.round(row.proposalConfidence * 100)
    return Object.freeze({
      copy: pct == null ? name : `${name} · ${pct}%`,
      proposedQePOC: row.proposedQePOC,
      confidence: row.proposalConfidence,
    })
  }
  const pct = row?.proposalConfidence == null ? null : Math.round(row.proposalConfidence * 100)
  const gate = pct == null ? 'No proposal' : `No proposal · ${pct}% < 90% gate`
  return Object.freeze({
    copy: gate,
    proposedQePOC: null,
    confidence: row?.proposalConfidence ?? null,
    reason: row?.abstentionReason ?? null,
  })
}
