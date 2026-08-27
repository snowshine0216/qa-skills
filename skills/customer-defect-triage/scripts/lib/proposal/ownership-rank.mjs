import { deepFreeze } from '../observation/schema.mjs'
import { evidenceSha256 } from '../owner/evidenceHash.mjs'
import { cssOwnershipOf, domainOwnersOf, haystackOf } from './ownership-signals.mjs'
import { LIVE_CONFIDENCE_THRESHOLD } from './precision.mjs'
import { mappedQesOf, proposalWhyOf } from './proposal-why.mjs'
import { rankEligibleCandidates } from './ranking.mjs'

const LIZHU_ACCOUNT_ID = '557058:65fbcfd5-7a9a-49f4-998d-298bfa908a5b'
const CSS_RAW = 0.82
const DOMAIN_RAW = 0.64
const FLOOR_RAW = 0.2
const HISTORY_CAP = 0.55
const UNMAPPED_RAW = 0.4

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
  const mapped = mappedQesOf(css).includes(row.candidateName)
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

const lizhuDecision = (candidates, reason, proposalWhy, confidence = UNMAPPED_RAW) => ({
  proposedQePOC: pocOf(candidates, lizhuAccountId(candidates)),
  proposalConfidence: confidence,
  abstentionReason: reason,
  fallbackReason: reason,
  proposalWhy,
})

const agreedDecision = (candidates, proposalWhy) => {
  const accountId = candidates.find((row) => row.candidateName === proposalWhy.cssQe)?.accountId
  const accepted = CSS_RAW >= LIVE_CONFIDENCE_THRESHOLD
  return {
    proposedQePOC: pocOf(candidates, accountId),
    proposalConfidence: CSS_RAW,
    abstentionReason: accepted ? null : 'below_threshold',
    fallbackReason: null,
    proposalWhy,
  }
}

const liveDisposition = (decided) =>
  decided.proposalWhy?.case === 'both' && decided.proposalConfidence >= LIVE_CONFIDENCE_THRESHOLD
    ? 'accepted'
    : 'human_review_required'

const decide = (ranking, candidates, css, domainOwners, extras) => {
  const proposalWhy = proposalWhyOf({ css, domainOwners, ...extras })
  if (proposalWhy.case === 'both') return agreedDecision(candidates, proposalWhy)
  if (proposalWhy.case !== 'below_60_unmapped') {
    return lizhuDecision(candidates, proposalWhy.case, proposalWhy)
  }
  return lizhuDecision(
    candidates,
    'below_60_unmapped',
    proposalWhy,
    ranking.candidates[0]?.rawScore ?? FLOOR_RAW,
  )
}

const withoutNwang = (decided, candidates) => {
  if (decided.proposedQePOC?.displayName !== 'nwang') return decided
  if (decided.proposalWhy?.case === 'both' && decided.proposalWhy.cssQe === 'nwang') {
    return decided
  }
  return lizhuDecision(candidates, decided.abstentionReason, decided.proposalWhy)
}

export const rankOwnership = (input = {}) => {
  const candidates = input.candidates ?? []
  const css = cssOwnershipOf(input.currentAssignee?.displayName)
  const haystack = haystackOf(input)
  const extras = { haystack, project: input.project }
  const domainOwners = css.unmapped ? [] : domainOwnersOf(haystack, input.project, mappedQesOf(css))
  const ranking = rankEligibleCandidates({
    eligibleAccountIds: candidates.map((row) => row.accountId),
    scoredOutput: { candidates: scoreRows(input, css, domainOwners) },
  })
  const decided = withoutNwang(decide(ranking, candidates, css, domainOwners, extras), candidates)
  return deepFreeze({
    ranking,
    ...decided,
    disposition: liveDisposition(decided),
  })
}
