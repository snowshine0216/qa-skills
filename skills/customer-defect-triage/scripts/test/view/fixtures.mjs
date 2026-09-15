import directory from '../../../config/operator-directory.json' with { type: 'json' }
import { CANDIDATE_ACCOUNT_IDS } from '../owner/fixtures.mjs'

export const JIRA_BASE = 'https://microstrategy.atlassian.net'
export const TITLE = 'Customer Defect Triage'
export const SUMMARY_KEYS = Object.freeze([
  'Escalated',
  'Unscheduled · AI proposed',
  'Unscheduled · Needs human review',
  'No progress ≥14 days',
])
export const XUYIN = CANDIDATE_ACCOUNT_IDS.xuyin
export const PCHEN = CANDIDATE_ACCOUNT_IDS.pchen
export const YAOLLI = CANDIDATE_ACCOUNT_IDS.yaolli
export const NOW = '2026-08-14T04:00:00.000Z'
export const CREATED = '2026-07-01T08:00:00.000Z'

export const processor = (accountId, overrides = {}) => ({
  accountId,
  firstProcessedAt: '2026-08-05T05:10:00.000Z',
  lastProcessedAt: '2026-08-05T05:40:00.000Z',
  reasons: ['roster_comment'],
  evidenceRefs: [{ commentId: `${accountId}-c1`, evidenceSha256: 'abc', observedAt: '2026-08-05T05:10:00.000Z' }],
  rosterPolicyVersion: 'roster-v1',
  rosterPolicyHash: 'def',
  ...overrides,
})

export const sourceRow = (overrides = {}) => ({
  issueKey: 'BCDA-1',
  project: { key: 'BCDA' },
  company: 'Acme',
  summary: 'Sanitized customer outage',
  inTriage: true,
  escalated: false,
  unscheduled: true,
  supportOnly: true,
  disposition: 'human_review_required',
  proposedQePOC: null,
  proposalConfidence: 0.62,
  abstentionReason: 'below_threshold',
  priority: { id: '3', name: 'Medium' },
  status: { name: 'Open', statusCategory: { key: 'new' } },
  currentAssignee: null,
  assignmentCommand: null,
  processedBy: [],
  processingEvidenceStatus: 'complete',
  latestComment: null,
  createdAt: CREATED,
  updatedAt: '2026-08-10T12:00:00.000Z',
  lastMeaningfulProgressAt: '2026-08-01T00:00:00.000Z',
  now: NOW,
  command: null,
  receipts: [],
  ...overrides,
})

export const escalatedRow = () => sourceRow({
  issueKey: 'BCFR-9',
  project: { key: 'BCFR' },
  escalated: true,
  unscheduled: false,
  disposition: null,
  proposalConfidence: null,
  abstentionReason: null,
  priority: { id: '1', name: 'Highest' },
})

export const acceptedRow = () => sourceRow({
  issueKey: 'BCED-4',
  project: { key: 'BCED' },
  disposition: 'accepted',
  proposedQePOC: { accountId: XUYIN, displayName: 'xuyin' },
  proposalConfidence: 0.94,
  abstentionReason: null,
  priority: { id: '2', name: 'High' },
  lastMeaningfulProgressAt: '2026-08-02T00:00:00.000Z',
})

export const eligibleNoProgressComment = (overrides = {}) => ({
  schemaVersion: 'no-progress-comment/v1',
  state: 'eligible',
  reason: 'stale-comment',
  lastCommentAt: '2026-07-20T00:00:00.000Z',
  basis: 'latest-comment',
  basisAt: '2026-07-20T00:00:00.000Z',
  ageDays: 25,
  asOf: NOW,
  ...overrides,
})

export const noProgressRow = () => sourceRow({
  issueKey: 'BCVE-2',
  project: { key: 'BCVE' },
  noProgress14Days: true,
  lastMeaningfulProgressAt: '2026-07-20T00:00:00.000Z',
  noProgressComment: eligibleNoProgressComment(),
  priority: { id: '4', name: 'Low' },
})

export const JIRA_INTEGRATION = Object.freeze({
  accountId: '712020:82dc7a64-83b7-48c8-9fe6-ce896a320b6c',
  displayName: 'Jira Integration',
  accountType: 'app',
})

export const botOnlyRow = (overrides = {}) => sourceRow({
  issueKey: 'BCFR-5960',
  project: { key: 'BCFR' },
  inTriage: false,
  unscheduled: false,
  comments: [{ author: JIRA_INTEGRATION }],
  latestComment: { authorDisplayName: 'Jira Integration', excerpt: 'synced', at: NOW },
  ...overrides,
})

export const humanLookedRow = (overrides = {}) => sourceRow({
  issueKey: 'BCVE-9909',
  project: { key: 'BCVE' },
  inTriage: false,
  unscheduled: false,
  comments: [{
    author: {
      accountId: 'person-xiaoning',
      displayName: 'Xiaoning Cui',
      accountType: 'atlassian',
    },
  }],
  latestComment: { authorDisplayName: 'Xiaoning Cui', excerpt: 'triaged', at: NOW },
  ...overrides,
})

export const nonTriageProcessed = () => sourceRow({
  issueKey: 'BCDA-10700',
  inTriage: false,
  unscheduled: false,
  supportOnly: false,
  membershipReason: 'not_triage_eligible',
  disposition: null,
  proposalConfidence: null,
  processedBy: [processor(PCHEN), processor(XUYIN, {
    firstProcessedAt: '2026-08-05T05:20:00.000Z',
    lastProcessedAt: '2026-08-05T06:00:00.000Z',
  })],
  processingEvidenceStatus: 'complete',
  currentAssignee: { accountId: YAOLLI, displayName: 'yaolli', team: 'Platform' },
  summary: 'Non-triage source issue',
  company: 'Contoso',
  latestComment: { excerpt: 'roster note', authorDisplayName: 'pchen', at: '2026-08-05T05:10:00.000Z' },
})

export const unresolvedRow = () => sourceRow({
  issueKey: 'BCIN-8',
  project: { key: 'BCIN' },
  inTriage: false,
  unscheduled: false,
  processingEvidenceStatus: 'unresolved',
  processedBy: [],
})

export const completeEmptyRow = () => sourceRow({
  issueKey: 'BCDA-3',
  inTriage: false,
  unscheduled: false,
  processingEvidenceStatus: 'complete',
  processedBy: [],
})

export const pendingAssignRow = () => sourceRow({
  issueKey: 'BCDA-22',
  disposition: 'accepted',
  proposedQePOC: { accountId: XUYIN, displayName: 'xuyin' },
  proposalConfidence: 0.93,
  currentAssignee: { accountId: YAOLLI, displayName: 'yaolli', team: 'Platform' },
  assignmentCommand: {
    selectedAccountId: PCHEN,
    state: 'requested',
    actionKind: 'assign',
    recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
  },
})

export const policyExceptionRow = () => sourceRow({
  issueKey: 'BCFR-11',
  project: { key: 'BCFR' },
  escalated: true,
  unscheduled: true,
  disposition: 'qe_poc_not_applicable_policy_exception',
  proposedQePOC: null,
  proposalConfidence: null,
  abstentionReason: null,
  priority: { id: '1', name: 'Highest' },
})

export const recentAssignedRow = () => sourceRow({
  issueKey: 'BCDA-30',
  inTriage: false,
  supportOnly: false,
  disposition: 'accepted',
  proposedQePOC: { accountId: XUYIN, displayName: 'xuyin' },
  proposalConfidence: 0.91,
  originProposalDecisionId: 'prop-30',
  sourceRevision: 'rev-30',
  command: {
    commandId: 'cmd-30', actionKind: 'assign', state: 'completed',
    remoteWrites: { assignee: true, serviceComment: true },
    completedAt: '2026-08-14T01:00:00.000Z',
    selectedAccountId: XUYIN,
  },
  receipts: [],
  currentAssignee: { accountId: XUYIN, displayName: 'xuyin', team: 'Triage' },
})

export const projection = (rows, overrides = {}) => ({
  rows,
  health: {
    status: 'ok',
    freshness: '2026-08-14T03:50:00.000Z',
    revision: 'rev-1',
    disk: { freeBytes: 1024 },
  },
  jiraBaseUrl: JIRA_BASE,
  revision: 'rev-1',
  ...overrides,
})

export const operatorDirectory = () => directory

export const movement = (overrides = {}) => ({
  issueKey: 'BCDA-22',
  company: 'Acme',
  movementType: 'assignment',
  source: 'Human assigned',
  recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
  currentAssignee: { accountId: PCHEN, displayName: 'pchen' },
  before: { assigneeAccountId: YAOLLI },
  after: { assigneeAccountId: PCHEN },
  at: '2026-08-13T06:00:00.000Z',
  commandId: 'cmd-22',
  originProposalDecisionId: 'prop-22',
  reconciliation: 'confirmed',
  ...overrides,
})

export const journalEvent = (overrides = {}) => ({
  eventId: 'evt-1',
  issueKey: 'BCDA-22',
  eventType: 'assignment',
  recordedOperator: { accountId: XUYIN, displayName: 'xuyin' },
  at: '2026-08-13T06:00:00.000Z',
  commandId: 'cmd-22',
  receiptIds: ['rcpt-1'],
  proposalDecisionId: 'prop-22',
  deliveryIds: ['del-1'],
  recoveryCommandId: null,
  ...overrides,
})
