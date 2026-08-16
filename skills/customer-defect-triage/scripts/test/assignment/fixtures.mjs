import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { validateOperatorDirectory } from '../../lib/operator/directory.mjs'
import { hashRosterPolicy, loadEligibleRoster } from '../../lib/owner/rosterPolicy.mjs'

export const YAOLLI = '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40'
export const XUYIN = '5c6689ca27daf22edc5dc5be'
export const PCHEN = '557058:68e32e34-94c8-4c62-8932-f4c221985b06'
export const OLD_ASSIGNEE = 'jira-prior-assignee'
export const SERVICE_ACCOUNT = 'jira-service-account'
export const ISSUE_KEY = 'BCDA-3401'
export const NOW = '2026-08-14T12:00:00.000Z'
export const REV = '2026-08-14T10:00:00.000Z'
export const FRESH_REV = '2026-08-14T12:05:00.000Z'
export const FINGERPRINT = 'a'.repeat(64)

export const loadedDirectory = () => validateOperatorDirectory(directory)
export const loadedRoster = () => loadEligibleRoster(roster)
export const rosterVersion = () => hashRosterPolicy(loadedRoster())
export const directoryBytes = () => JSON.stringify(directory)

export const approvalFor = (loaded = loadedDirectory(), bytes = directoryBytes()) => ({
  schemaVersion: 'customer-defect-triage/operator-directory-approval/v1',
  decision: 'approved',
  directoryPath: 'skills/customer-defect-triage/config/operator-directory.json',
  directoryVersion: loaded.version,
  directorySha256: sha256(bytes),
  enabledAccountIds: loaded.operators.filter((row) => row.enabled).map((row) => row.accountId),
  allowedRoles: ['recorded_operator', 'triage_lead'],
  reviewedBy: 'xuyin',
  approvedAt: NOW,
})

export const assignmentPayload = (overrides = {}) => ({
  issueKey: ISSUE_KEY,
  actionKind: 'assign',
  selectedAccountId: YAOLLI,
  expectedSourceRevision: REV,
  rosterPolicyVersion: rosterVersion(),
  operatorAccountId: XUYIN,
  directoryVersion: loadedDirectory().version,
  overrideReason: null,
  proposalDecisionFingerprint: FINGERPRINT,
  priorCommandId: null,
  originProposalDecisionRef: null,
  ...overrides,
})

export const hashPayload = (payload = assignmentPayload()) => sha256(canonicalJson(payload))

export const issueState = (assigneeAccountId, updated = REV, extra = {}) => ({
  key: ISSUE_KEY,
  fields: { assignee: assigneeAccountId ? { accountId: assigneeAccountId } : null, updated },
  ...extra,
})

export const OLD = issueState(OLD_ASSIGNEE)
export const SELECTED = issueState(YAOLLI, FRESH_REV)

export const proposalDecision = (accountId = YAOLLI) => ({
  disposition: accountId ? 'accepted' : 'human_review_required',
  proposedQePOC: accountId ? { accountId } : null,
  proposalConfidence: accountId ? 0.93 : null,
  proposalSource: 'ranking',
  fingerprint: FINGERPRINT,
})

export const projectionsFor = (overrides = {}) => ({
  issueKey: ISSUE_KEY,
  project: 'BCDA',
  sourceRevision: REV,
  proposalDecision: proposalDecision(YAOLLI),
  currentAssignee: null,
  ...overrides,
})

export const COMMAND = Object.freeze({
  commandId: 'cmd-reread',
  payloadHash: hashPayload(),
  actionKind: 'assign',
  state: 'requested',
  issueKey: ISSUE_KEY,
  selectedAccountId: YAOLLI,
  expectedSourceRevision: REV,
  rosterPolicyVersion: rosterVersion(),
  overrideReason: null,
  proposalDecisionFingerprint: FINGERPRINT,
  originProposalDecisionRef: FINGERPRINT,
  originAccountId: YAOLLI,
  priorCommandId: null,
  operatorSnapshot: Object.freeze({
    accountId: XUYIN,
    displayName: 'xuyin',
    directoryVersion: loadedDirectory().version,
    source: 'self_selected',
    verified: false,
  }),
  completed: false,
  resumable: true,
  assignmentCommand: Object.freeze({ selectedAccountId: YAOLLI }),
  currentAssignee: null,
})

export const markerComment = ({
  commandId = COMMAND.commandId,
  payloadHash = COMMAND.payloadHash,
  schema = 'customer-defect-triage/assignment/v1',
  authorAccountId = SERVICE_ACCOUNT,
  id = 'c-1',
  extra = {},
} = {}) => ({
  id,
  author: { accountId: authorAccountId },
  body: {
    type: 'doc',
    version: 1,
    content: [{
      type: 'codeBlock',
      content: [{
        type: 'text',
        text: canonicalJson({
          marker: schema, commandId, payloadHash, selectedAccountId: YAOLLI, ...extra,
        }),
      }],
    }],
  },
})

export const createMemoryStore = (seed = {}) => {
  const records = { ...seed }
  return {
    get: (id) => records[id] ?? null,
    put: (record) => {
      records[record.commandId] = record
      return record
    },
    all: () => Object.values(records),
  }
}

export const newOutputDir = () => mkdtempSync(join(tmpdir(), 'assign-out-'))

export const attachLease = (deps = {}) => ({
  outputDir: newOutputDir(),
  pid: 11,
  ownerId: 'assigner-a',
  isProcessAlive: (pid) => pid === (deps.pid ?? 11),
  ...deps,
})

export const fakeJira = ({
  putStatus = 204,
  reread = SELECTED,
  comments = [],
  commentUncertain = false,
  assigneeUncertain = false,
  addCommentError = null,
  hidePostedComments = false,
  serviceAccountId = SERVICE_ACCOUNT,
  now = NOW,
} = {}) => {
  const writes = { assignee: 0, comment: 0 }
  let flushCount = 0
  let seen = Array.isArray(comments) ? [...comments] : []
  const current = () => (typeof reread === 'function' ? reread() : reread)
  return {
    putStatus,
    get reread() { return current() },
    writes,
    get flushCount() { return flushCount },
    serviceAccountId,
    now: () => now,
    flushLedger: async () => { flushCount += 1 },
    setAssignee: async () => {
      writes.flushedBeforeAssignee = flushCount
      writes.assignee += 1
      if (assigneeUncertain) {
        throw Object.assign(new Error('Jira assignee timed out'), { type: 'TIMEOUT' })
      }
      if (putStatus >= 400) {
        throw Object.assign(new Error('Jira assignee rejected'), { status: putStatus })
      }
      return putStatus === 204 ? null : { status: putStatus }
    },
    getIssue: async () => current(),
    getAllIssueComments: async () => seen,
    addComment: async (_config, _key, body) => {
      writes.flushedBeforeComment = flushCount
      writes.comment += 1
      if (commentUncertain) throw Object.assign(new Error('Jira comment timed out'), { type: 'TIMEOUT' })
      if (addCommentError) throw addCommentError
      const created = { id: `c-${writes.comment}`, author: { accountId: serviceAccountId }, body }
      if (!hidePostedComments) seen = [...seen, created]
      return created
    },
  }
}

export const baseDeps = (overrides = {}) => {
  const loaded = loadedDirectory()
  const bytes = directoryBytes()
  const jira = overrides.jira ?? fakeJira(overrides.jiraOptions ?? {})
  const { jira: _ignored, jiraOptions: _opts, ...rest } = overrides
  return {
    directory: loaded,
    approval: approvalFor(loaded, bytes),
    directoryBytes: bytes,
    rosterPolicy: loadedRoster(),
    rosterPolicyVersion: rosterVersion(),
    store: createMemoryStore(),
    now: () => NOW,
    pid: 11,
    ownerId: 'assigner-a',
    startTime: NOW,
    isProcessAlive: (pid) => pid === 11,
    serviceAccountId: SERVICE_ACCOUNT,
    reconciliationIntervalMs: 60_000,
    commandDeadlineMs: 60_000,
    outputDir: newOutputDir(),
    ...jira,
    jira,
    ...rest,
  }
}

export const assignRequest = (overrides = {}) => ({
  commandId: 'cmd-1',
  issueKey: ISSUE_KEY,
  actionKind: 'assign',
  selectedAccountId: YAOLLI,
  expectedSourceRevision: REV,
  rosterPolicyVersion: rosterVersion(),
  operatorAccountId: XUYIN,
  directoryVersion: loadedDirectory().version,
  overrideReason: null,
  proposalDecisionFingerprint: FINGERPRINT,
  ...overrides,
})
