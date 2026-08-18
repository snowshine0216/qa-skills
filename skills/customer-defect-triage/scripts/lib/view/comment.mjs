import { LIVE_CONFIDENCE_THRESHOLD } from '../proposal/precision.mjs'
import { NO_COMMENTS } from './constants.mjs'
import { processorsOf } from './processed.mjs'

const BELOW_GATE = `< ${Math.round(LIVE_CONFIDENCE_THRESHOLD * 100)}% gate`

export const latestCommentOf = (row) => {
  const comment = row?.latestComment
  if (comment?.excerpt || comment?.authorDisplayName || comment?.at) {
    return Object.freeze({
      excerpt: comment.excerpt ?? null,
      authorDisplayName: comment.authorDisplayName ?? comment.author ?? null,
      taggedDisplayNames: Object.freeze([...(comment.taggedDisplayNames ?? [])]),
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
  if (row?.escalated === true || row?.disposition === 'qe_poc_not_applicable_policy_exception') {
    return Object.freeze({
      copy: 'Policy exception — no QE proposal',
      proposedQePOC: null,
      confidence: null,
      reason: null,
    })
  }
  if (row?.disposition !== 'accepted' && processorsOf(row).length > 0) {
    return Object.freeze({
      copy: 'QE processing known — not proposal eligible',
      proposedQePOC: null,
      confidence: row?.proposalConfidence ?? null,
      reason: 'rostered_qe_already_processed',
    })
  }
  if (row?.disposition === 'human_review_required' && row?.abstentionReason === 'missing_evidence') {
    return Object.freeze({
      copy: 'Needs human review · no live ranking',
      proposedQePOC: null,
      confidence: row.proposalConfidence ?? null,
      reason: 'missing_evidence',
    })
  }
  return noProposalCopy(row)
}

const LOW_REASONS = new Set([
  'below_60_unmapped',
  'unmapped_css',
  'css_only',
  'domain_only',
  'css_domain_conflict',
])

const noProposalCopy = (row) => {
  const pct = row?.proposalConfidence == null ? null : Math.round(row.proposalConfidence * 100)
  const suggested = row?.proposedQePOC?.displayName ?? row?.proposedQePOC?.accountId ?? null
  const reason = row?.abstentionReason ?? null
  const low = LOW_REASONS.has(reason)
  const copy = pct == null
    ? 'No proposal'
    : low && suggested
      ? `No proposal · ${suggested} · ${pct}% · ${reason}`
      : suggested
        ? `No proposal · ${suggested} · ${pct}% ${BELOW_GATE}`
        : `No proposal · ${pct}% ${BELOW_GATE}`
  return Object.freeze({
    copy,
    proposedQePOC: row?.proposedQePOC ?? null,
    confidence: row?.proposalConfidence ?? null,
    reason,
    ...(row?.proposalWhy?.sentence ? { why: row.proposalWhy.sentence } : {}),
  })
}
