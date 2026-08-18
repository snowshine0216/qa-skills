import { LIVE_ACCOUNT_IDS, toPresentationRoster } from '../owner/liveRoster.mjs'
import { processorsOf } from '../view/processed.mjs'
import { rankOwnership as defaultRankOwnership } from './ownership-rank.mjs'

const isPolicy = (roster) => Array.isArray(roster?.candidates)

const presentationOf = (roster) => isPolicy(roster)
  ? toPresentationRoster(roster)
  : [...(roster ?? [])]

const candidatesOf = (roster, presentation) => isPolicy(roster)
  ? roster.candidates.map(({ candidateName, accountId }) => ({ candidateName, accountId }))
  : presentation.map(({ displayName, accountId }) => ({ candidateName: displayName, accountId }))

const requireNwang = (presentation) => {
  if (!presentation.some((row) => row.accountId === LIVE_ACCOUNT_IDS.nwang)) {
    throw new Error('Live presentation roster must include nwang')
  }
  return presentation
}

const skipRanking = (row) => row?.escalated === true
  || row?.disposition === 'qe_poc_not_applicable_policy_exception'
  || row?.disposition === 'not_proposal_eligible'
  || processorsOf(row).length > 0

const applyRow = (row, { candidates, rankOwnership }) => {
  if (skipRanking(row)) return { ...row }
  const ranked = rankOwnership({
    issueKey: row.issueKey,
    summary: row.summary,
    latestComment: row.latestComment,
    latestStatus: row.latestStatus,
    currentAssignee: row.currentAssignee,
    historyPriors: row.historyPriors,
    candidates,
    project: row.project?.key ?? (typeof row.project === 'string' ? row.project : null),
  })
  return {
    ...row,
    ranking: ranked.ranking,
    proposedQePOC: ranked.proposedQePOC,
    proposalConfidence: ranked.proposalConfidence,
    abstentionReason: ranked.abstentionReason,
    fallbackReason: ranked.fallbackReason,
    disposition: ranked.disposition,
    proposalWhy: ranked.proposalWhy,
  }
}

export const applyOwnershipToProjection = (projection, {
  roster,
  rankOwnership = defaultRankOwnership,
} = {}) => {
  const presentation = requireNwang(presentationOf(roster))
  const candidates = candidatesOf(roster, presentation)
  return {
    ...projection,
    roster: presentation,
    rows: (projection?.rows ?? []).map((row) => applyRow(row, { candidates, rankOwnership })),
  }
}
