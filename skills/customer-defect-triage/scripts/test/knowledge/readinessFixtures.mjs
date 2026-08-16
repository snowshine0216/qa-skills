import { INPUT, acceptedOwnerFeedback, closedSnapshot, observation } from './fixtures.mjs'

export const INCOMPLETE_REASONS = Object.freeze([
  'missing-reusable-lesson',
  'missing-evidence-provenance',
  'automation-only-unverified',
  'unresolved-contradiction',
  'missing-environment-context',
])

export const REJECTED_REASONS = Object.freeze([
  'secret-scan-failed',
  'invalid-evidence-ref',
  'schema-invalid',
])

const emptyLessons = () => ({
  rootCause: [],
  workaround: [],
  fix: [],
  acceptedOwnershipFacts: [],
})

export const baseRecord = (overrides = {}) => ({
  schemaVersion: 1,
  issueKey: 'BCDA-10880',
  lifecycleGeneration: 1,
  closureRevision: 'c'.repeat(64),
  closedAt: '2026-08-03T08:00:00.000Z',
  jira: { status: 'Done', resolution: 'Fixed', primaryOwnerAccountId: 'jira-account-id' },
  triage: { reproductionState: 'not_reproduced', informationState: 'ready' },
  lessons: emptyLessons(),
  provenance: [],
  knowledgeReadiness: { status: 'incomplete', reasons: ['missing-reusable-lesson'] },
  supersededByReopen: null,
  ...overrides,
  jira: { status: 'Done', resolution: 'Fixed', primaryOwnerAccountId: 'jira-account-id', ...overrides.jira },
  triage: { reproductionState: 'not_reproduced', informationState: 'ready', ...overrides.triage },
  lessons: { ...emptyLessons(), ...overrides.lessons },
})

export const humanRootCause = () => baseRecord({
  lessons: {
    rootCause: [{
      evidenceId: 'comment-1',
      excerpt: 'Null dereference after the saved filter is applied.',
      authorKind: 'human',
      environment: 'customer',
      sourceKind: 'jira_comment',
    }],
  },
  provenance: [{
    evidenceId: 'comment-1',
    sourceKind: 'jira_comment',
    createdAt: '2026-08-02T12:00:00.000Z',
    authorKind: 'human',
    environment: 'customer',
  }],
})

export const emptyBuiltInput = () => ({
  ...INPUT,
  observations: [],
  snapshot: closedSnapshot({
    triage: { reproductionState: 'not_reproduced', informationState: 'ready' },
  }),
})

export const automationObservation = (overrides = {}) => observation({
  authorKind: 'automation',
  ...overrides,
})

export { INPUT, acceptedOwnerFeedback, closedSnapshot, observation }
