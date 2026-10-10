import { isRosterEligibleAt } from '../owner/rosterPolicy.mjs'
import { rankOwnership } from '../proposal/ownership-rank.mjs'

const unavailable = (row) => ({
  ...row, ranking: null, proposedQePOC: null, proposalConfidence: null,
  disposition: row.eligible ? 'human_review_required' : row.disposition,
  abstentionReason: row.eligible ? 'non_roster_output' : null,
  proposalWhy: null, fallbackReason: null,
  assignmentPolicy: { allowed: false, code: 'no_authorized_candidate',
    reason: 'No roster candidate is authorized for this Jira project' },
})

export function applyBiOwnership(row, rosterPolicy, now) {
  if (!row.operationalMember) return { ...unavailable(row), disposition: 'not_proposal_eligible' }
  const candidates = (rosterPolicy?.candidates ?? []).filter((candidate) =>
    isRosterEligibleAt(candidate, now, { project: 'BI', issueKey: row.issueKey }))
  if (candidates.length === 0) return unavailable(row)
  if (!row.eligible) return { ...row }
  const ranked = rankOwnership({ ...row, project: 'BI', candidates })
  const authorized = candidates.some((candidate) => candidate.accountId === ranked.proposedQePOC?.accountId)
  return authorized ? { ...row, ...ranked } : unavailable(row)
}
