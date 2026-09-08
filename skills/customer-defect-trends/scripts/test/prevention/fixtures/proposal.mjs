const freezeValue = (value) => {
  if (Array.isArray(value)) return Object.freeze(value.map((item) => freezeValue(item)))
  if (value && typeof value === 'object') {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, freezeValue(child)]),
    ))
  }
  return value
}

export const freeze = freezeValue

export const PROPOSAL_ID = 'prev-proposal-1'
export const PROPOSAL_DIGEST = 'gap-miner-digest-aaa'
export const SEMANTIC_DIGEST = 'semantic-digest-aaa'
export const EVIDENCE_DIGEST = 'evidence-digest-aaa'
export const CREATED_AT = '2026-09-01T00:00:00.000Z'

export function gapMinerRecord(overrides = {}) {
  return freeze({
    proposal_id: PROPOSAL_ID,
    proposal_digest: PROPOSAL_DIGEST,
    semantic_digest: SEMANTIC_DIGEST,
    owner: 'qa-plan-gap-miner',
    article: { type: 'cross_functional', pattern_id: 'pattern-1' },
    approval: {
      event_id: 'evt-approve-1',
      decision: 'approve',
      reviewer: 'gap-reviewer',
      proposal_id: PROPOSAL_ID,
      proposal_digest: PROPOSAL_DIGEST,
    },
    status: 'reviewed',
    actionType: 'detection',
    supportedGap: { id: 'gap-1', kind: 'detection' },
    hypothesis: null,
    scope: { artifacts: ['lib-a'] },
    intendedCheck: { checkId: 'chk-1', kind: 'detection-replay' },
    evidenceDigest: EVIDENCE_DIGEST,
    ...overrides,
  })
}

export function trendsProposal(overrides = {}) {
  return freeze({
    proposalId: PROPOSAL_ID,
    version: 'v1',
    digest: PROPOSAL_DIGEST,
    evidenceDigest: EVIDENCE_DIGEST,
    actionType: 'detection',
    supportedGap: { id: 'gap-1', kind: 'detection' },
    hypothesis: null,
    scope: { artifacts: ['lib-a'] },
    intendedCheck: { checkId: 'chk-1', kind: 'detection-replay' },
    owner: 'pilot-owner',
    ...overrides,
  })
}

export function approvalInput(proposal, overrides = {}) {
  return freeze({
    approverId: 'pilot-owner',
    proposalId: proposal.proposalId,
    proposalVersion: proposal.version,
    proposalDigest: proposal.digest,
    reviewedEvidenceDigest: proposal.evidenceDigest,
    kind: 'self-review',
    createdAt: CREATED_AT,
    ...overrides,
  })
}
