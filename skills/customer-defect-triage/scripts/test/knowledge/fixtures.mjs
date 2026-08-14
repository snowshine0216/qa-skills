export const CLOSURE_REVISION = 'c'.repeat(64)

export const SHADOW_PROPOSAL = Object.freeze({
  accountId: 'shadow-proposed-owner',
  displayName: 'Unaccepted Proposal',
})

const observation = (overrides = {}) => ({
  evidenceId: 'comment-1',
  issueKey: 'BCDA-10880',
  authorKind: 'human',
  sourceKind: 'jira_comment',
  createdAt: '2026-08-02T12:00:00.000Z',
  environment: 'customer',
  outcome: 'root_cause_identified',
  confidence: 0.9,
  excerpt: 'Null dereference after the saved filter is applied.',
  ...overrides,
})

export const closedSnapshot = (overrides = {}) => ({
  issueKey: 'BCDA-10880',
  lifecycleGeneration: 1,
  closureRevision: CLOSURE_REVISION,
  closedAt: '2026-08-03T08:00:00.000Z',
  status: 'Done',
  resolution: 'Fixed',
  primaryOwner: { accountId: 'jira-account-id' },
  triage: { reproductionState: 'confirmed', informationState: 'ready' },
  description: 'Customer Acme reports a failure in production.',
  ...overrides,
})

export const INPUT = Object.freeze({
  snapshot: Object.freeze(closedSnapshot()),
  observations: Object.freeze([Object.freeze(observation())]),
  ownerFeedback: Object.freeze({ issueKey: 'BCDA-10880', accepted: Object.freeze([]) }),
})

export const acceptedOwnerFeedback = (accountId = 'jira-account-id') => Object.freeze({
  issueKey: 'BCDA-10880',
  accepted: Object.freeze([Object.freeze({
    accountId,
    evidenceId: 'review-1',
    acceptedAt: '2026-08-03T07:00:00.000Z',
  })]),
})

export { observation }
