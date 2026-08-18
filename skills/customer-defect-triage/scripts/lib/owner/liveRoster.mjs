import { requireExactSourceScope } from '../source-scope.mjs'
import { requireBodyFree } from './bodyFree.mjs'
import { CANDIDATE_ACCOUNT_IDS, CANDIDATE_ORDER } from './candidateUniverse.mjs'
import { approveEligibleRoster, hashRosterPolicy, mappingEvidenceSha256 } from './rosterPolicy.mjs'

export const NWANG_ACCOUNT_ID = '5c044c2fd8fae3561c1966c0'
export const LIVE_CANDIDATE_ORDER = Object.freeze([...CANDIDATE_ORDER, 'nwang'])
export const LIVE_ACCOUNT_IDS = Object.freeze({
  ...CANDIDATE_ACCOUNT_IDS,
  nwang: NWANG_ACCOUNT_ID,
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

const validCandidate = (row, index) => row?.candidateName === LIVE_CANDIDATE_ORDER[index]
  && row.accountId === LIVE_ACCOUNT_IDS[LIVE_CANDIDATE_ORDER[index]]
  && typeof row.mappingCaveat === 'string'
  && row.mappingEvidenceSha256 === mappingEvidenceSha256(row)
  && typeof row.eligible === 'boolean'
  && typeof row.managerRestriction === 'string'
  && typeof row.availabilityRestriction === 'string'
  && typeof row.effectiveFrom === 'string'
  && typeof intervalEnd(row) === 'string'
  && typeof row.team === 'string'
  && typeof row.domain === 'string'
  && !Object.hasOwn(row, 'displayName')

export const loadLiveEligibleRoster = (document) => {
  requireExactSourceScope(document?.projects)
  const candidates = document?.candidates
  if (!Array.isArray(candidates) || candidates.length !== LIVE_CANDIDATE_ORDER.length
    || !candidates.every(validCandidate)) {
    throw new Error('Live eligible roster must resolve the sealed 12 plus nwang')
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

const freshLiveApproval = (policy) => {
  const rosterPolicyHash = hashRosterPolicy(policy)
  return {
    decision: 'approved',
    approvedBy: 'xuyin',
    approvedAt: '2026-08-06T12:00:00.000Z',
    rosterPolicyHash,
    rosterPolicyVersion: rosterPolicyHash,
    eligibleAccountIds: eligibleAccountIds(policy),
  }
}

export const approveLiveEligibleRoster = (document, approval) => {
  const policy = loadLiveEligibleRoster(document)
  return approveEligibleRoster({
    policy,
    approval: approval ?? freshLiveApproval(policy),
  })
}

export const toPresentationRoster = (policy) => (policy.candidates ?? []).map((row) => ({
  accountId: row.accountId,
  displayName: row.candidateName,
}))
