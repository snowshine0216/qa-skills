import { deepFreeze } from '../observation/schema.mjs'
import { evidenceSha256 } from '../owner/evidenceHash.mjs'
import { cssOwnershipOf, domainOwnersOf, haystackOf } from './ownership-signals.mjs'
import { rankEligibleCandidates } from './ranking.mjs'

const LIZHU_ACCOUNT_ID = '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b'
const CSS_RAW = 0.82
const DOMAIN_RAW = 0.64
const FLOOR_RAW = 0.2
const HISTORY_CAP = 0.55
const UNMAPPED_RAW = 0.4
const REVIEW_FLOOR = 0.6

const historyCountOf = (priors, accountId) =>
  (priors ?? []).find((row) => row.accountId === accountId)?.count ?? 0

const historyRaw = (count) => Math.min(HISTORY_CAP, FLOOR_RAW + 0.1 * count)

const lizhuAccountId = (candidates) =>
  candidates.find((row) => row.candidateName === 'lizhu')?.accountId ?? LIZHU_ACCOUNT_ID

const pocOf = (candidates, accountId) => ({
  accountId,
  displayName: candidates.find((row) => row.accountId === accountId)?.candidateName
    ?? (accountId === LIZHU_ACCOUNT_ID ? 'lizhu' : accountId),
})

const rawScoreOf = ({ mapped, domain, count }) => {
  if (mapped) return CSS_RAW
  if (domain) return DOMAIN_RAW
  if (count > 0) return historyRaw(count)
  return FLOOR_RAW
}

const scoreRows = (input, css, domainOwners) => (input.candidates ?? []).map((row) => {
  const count = historyCountOf(input.historyPriors, row.accountId)
  const mapped = css.mappedQe === row.candidateName
  const domain = domainOwners.includes(row.candidateName)
  const rawScore = css.unmapped
    ? (row.candidateName === 'lizhu' ? UNMAPPED_RAW : FLOOR_RAW)
    : rawScoreOf({ mapped, domain, count })
  return {
    accountId: row.accountId,
    rawScore,
    evidenceHash: evidenceSha256({
      issueKey: input.issueKey ?? null,
      accountId: row.accountId,
      signals: { mappedQe: css.mappedQe, unmapped: css.unmapped, mapped, domain, historyCount: count },
    }),
  }
})

const decide = (ranking, candidates, css) => {
  if (css.unmapped) {
    return {
      proposedQePOC: pocOf(candidates, lizhuAccountId(candidates)),
      proposalConfidence: UNMAPPED_RAW,
      abstentionReason: 'unmapped_css',
      fallbackReason: 'unmapped_css',
    }
  }
  const topRaw = ranking.candidates[0]?.rawScore ?? FLOOR_RAW
  if (topRaw < REVIEW_FLOOR) {
    return {
      proposedQePOC: pocOf(candidates, lizhuAccountId(candidates)),
      proposalConfidence: topRaw,
      abstentionReason: 'below_60_unmapped',
      fallbackReason: 'below_60_unmapped',
    }
  }
  return {
    proposedQePOC: pocOf(candidates, ranking.candidates[0].accountId),
    proposalConfidence: topRaw,
    abstentionReason: 'below_threshold',
    fallbackReason: null,
  }
}

export const rankOwnership = (input = {}) => {
  const candidates = input.candidates ?? []
  const css = cssOwnershipOf(input.currentAssignee?.displayName)
  const domainOwners = css.unmapped ? [] : domainOwnersOf(haystackOf(input))
  const ranking = rankEligibleCandidates({
    eligibleAccountIds: candidates.map((row) => row.accountId),
    scoredOutput: { candidates: scoreRows(input, css, domainOwners) },
  })
  return deepFreeze({
    ranking,
    ...decide(ranking, candidates, css),
    disposition: 'human_review_required',
  })
}
