import universe from '../../../config/qe-candidate-universe.json' with { type: 'json' }
import { requireExactSourceScope } from '../source-scope.mjs'
import { requireBodyFree } from './bodyFree.mjs'
import { CANDIDATE_ACCOUNT_IDS, CANDIDATE_ORDER, loadCandidateUniverse } from './candidateUniverse.mjs'
import { evidenceSha256 } from './evidenceHash.mjs'
import { before, notAfter } from './timestamp.mjs'

export const mappingEvidenceSha256 = (row) => evidenceSha256({
  candidateName: row.candidateName,
  accountId: row.accountId,
  mappingCaveat: row.mappingCaveat,
})

const intervalEnd = (row) => row.effectiveUntil ?? row.effectiveTo

const rosterFields = (row) => ({
  candidateName: row.candidateName,
  accountId: row.accountId,
  mappingCaveat: row.mappingCaveat,
  mappingEvidenceSha256: row.mappingEvidenceSha256,
  eligible: row.eligible,
  managerRestriction: row.managerRestriction,
  availabilityRestriction: row.availabilityRestriction,
  effectiveFrom: row.effectiveFrom,
  effectiveUntil: intervalEnd(row),
  team: row.team,
  domain: row.domain,
  issueRestrictions: row.issueRestrictions ?? null,
})

export const hashRosterPolicy = (policy) => evidenceSha256({
  schemaVersion: policy.schemaVersion,
  projects: policy.projects,
  candidates: (policy.candidates ?? []).map(rosterFields),
})

const validCandidate = (row, index, researched) => row?.candidateName === CANDIDATE_ORDER[index]
  && row.accountId === CANDIDATE_ACCOUNT_IDS[CANDIDATE_ORDER[index]]
  && row.mappingCaveat === researched.candidates[index].mappingCaveat
  && row.mappingEvidenceSha256 === mappingEvidenceSha256(row)
  && typeof row.eligible === 'boolean'
  && typeof row.managerRestriction === 'string'
  && typeof row.availabilityRestriction === 'string'
  && typeof row.effectiveFrom === 'string'
  && typeof intervalEnd(row) === 'string'
  && typeof row.team === 'string'
  && typeof row.domain === 'string'
  && !Object.hasOwn(row, 'displayName')

export const loadEligibleRoster = (document) => {
  const researched = loadCandidateUniverse(universe)
  requireExactSourceScope(document?.projects)
  const candidates = document?.candidates
  if (!Array.isArray(candidates) || candidates.length !== CANDIDATE_ORDER.length
    || !candidates.every((row, index) => validCandidate(row, index, researched))) {
    throw new Error('Eligible roster must resolve the exact 12-candidate universe')
  }
  return requireBodyFree({
    schemaVersion: document.schemaVersion,
    projects: document.projects,
    candidates: candidates.map(rosterFields),
  })
}

const eligibleAccountIds = (policy) => policy.candidates
  .filter((row) => row.eligible)
  .map((row) => row.accountId)

const sameAccountIds = (left, right) => Array.isArray(left)
  && Array.isArray(right)
  && left.length === right.length
  && left.every((accountId, index) => accountId === right[index])

const isFreshApproval = (policy, approval, rosterPolicyHash) => approval?.decision === 'approved'
  && approval.approvedBy === 'xuyin'
  && typeof approval.approvedAt === 'string'
  && Number.isFinite(Date.parse(approval.approvedAt))
  && approval.rosterPolicyHash === rosterPolicyHash
  && approval.rosterPolicyVersion === rosterPolicyHash
  && sameAccountIds(approval.eligibleAccountIds, eligibleAccountIds(policy))

export const approveEligibleRoster = ({ policy, approval }) => {
  const loaded = policy?.candidates ? policy : loadEligibleRoster(policy)
  const rosterPolicyHash = hashRosterPolicy(loaded)
  if (!isFreshApproval(loaded, approval, rosterPolicyHash)) {
    throw new Error('Roster approval is missing or stale')
  }
  return requireBodyFree({
    approved: true,
    approvedBy: approval.approvedBy,
    approvedAt: approval.approvedAt,
    rosterPolicyVersion: rosterPolicyHash,
    rosterPolicyHash,
    eligibleAccountIds: eligibleAccountIds(loaded),
    candidates: loaded.candidates,
    policy: loaded,
  })
}

const hasText = (value) => typeof value === 'string' && value.length > 0

const allowDecision = (allowed, actual) => {
  if (!Array.isArray(allowed)) return 'eligible'
  if (!hasText(actual)) return 'unevaluable'
  return allowed.includes(actual) ? 'eligible' : 'ineligible'
}

const denyDecision = (denied, actual) => {
  if (!Array.isArray(denied) || denied.length === 0) return 'eligible'
  if (!hasText(actual)) return 'unevaluable'
  return denied.includes(actual) ? 'ineligible' : 'eligible'
}

const combineDecision = (left, right) => {
  if (left === 'ineligible' || right === 'ineligible') return 'ineligible'
  if (left === 'unevaluable' || right === 'unevaluable') return 'unevaluable'
  return 'eligible'
}

const issueRestrictionDecision = (restrictions, issue) => {
  if (!restrictions) return 'eligible'
  return combineDecision(
    allowDecision(restrictions.projects, issue?.project),
    combineDecision(
      allowDecision(restrictions.issueKeys, issue?.issueKey),
      denyDecision(restrictions.excludeIssueKeys, issue?.issueKey),
    ),
  )
}

const intervalDecision = (candidate, timestamp) => {
  const until = intervalEnd(candidate)
  if (!notAfter(candidate.effectiveFrom, timestamp) && !before(timestamp, candidate.effectiveFrom)) {
    return 'unevaluable'
  }
  if (!before(timestamp, until) && !notAfter(until, timestamp)) return 'unevaluable'
  return notAfter(candidate.effectiveFrom, timestamp) && before(timestamp, until)
    ? 'eligible'
    : 'ineligible'
}

export const rosterEligibilityAt = (candidate, timestamp, issue) => {
  if (!candidate?.eligible || candidate.managerRestriction !== 'allow'
    || candidate.availabilityRestriction !== 'allow') {
    return 'ineligible'
  }
  const interval = intervalDecision(candidate, timestamp)
  return interval === 'eligible' ? issueRestrictionDecision(candidate.issueRestrictions, issue) : interval
}

export const isRosterEligibleAt = (candidate, timestamp, issue) =>
  rosterEligibilityAt(candidate, timestamp, issue) === 'eligible'

export const findEligibleCandidate = (rosterPolicy, accountId, timestamp, issue) =>
  (rosterPolicy.candidates ?? []).find((row) => row.accountId === accountId
    && isRosterEligibleAt(row, timestamp, issue)) ?? null
