import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import { canonicalJson } from '../canonical-json.mjs'
import { sha256 } from '../sha256.mjs'
import { validateOperatorDirectory } from '../operator/directory.mjs'
import { hashRosterPolicy, loadEligibleRoster } from '../owner/rosterPolicy.mjs'
import { hashAssignmentPayload } from './command.mjs'
import { ASSIGNMENT_MARKER } from './comment.mjs'

export const YAOLLI = '557058:f1aadaf6-0464-4c4b-918e-d2527198eb40'
export const XUYIN = '5c6689ca27daf22edc5dc5be'
export const PCHEN = '557058:68e32e34-94c8-4c62-8932-f4c221985b06'
export const ISSUE = 'BCDA-3401'
export const REV = '2026-08-14T10:00:00.000Z'
export const FRESH = '2026-08-14T12:05:00.000Z'
export const NOW = '2026-08-14T12:00:00.000Z'
export const FP = 'a'.repeat(64)
export const SVC = 'jira-service-account'

export const zero = () => ({
  duplicateLogicalMovementCount: 0, duplicateCommentWriteCount: 0,
  staleFenceWriteCount: 0, unreconciledSuccessCount: 0,
})
export const ok = (state, record = {}) => ({ metrics: zero(), state, record, failed: false })
export const bad = (state, extra = {}) => ({ metrics: { ...zero(), ...extra }, state, record: {}, failed: true })

export const loaded = () => validateOperatorDirectory(directory)
export const bytes = () => JSON.stringify(directory)
export const rosterPolicy = () => loadEligibleRoster(roster)
export const approval = () => ({
  schemaVersion: 'customer-defect-triage/operator-directory-approval/v1',
  decision: 'approved', directoryPath: 'skills/customer-defect-triage/config/operator-directory.json',
  directoryVersion: loaded().version, directorySha256: sha256(bytes()),
  enabledAccountIds: loaded().operators.filter((row) => row.enabled).map((row) => row.accountId),
  allowedRoles: ['recorded_operator', 'triage_lead'], reviewedBy: 'xuyin', approvedAt: NOW,
})
export const issue = (accountId, updated = REV) => ({
  key: ISSUE, fields: { assignee: accountId ? { accountId } : null, updated },
})
export const payload = (overrides = {}) => ({
  issueKey: ISSUE, actionKind: 'assign', selectedAccountId: YAOLLI, expectedSourceRevision: REV,
  rosterPolicyVersion: hashRosterPolicy(rosterPolicy()), operatorAccountId: XUYIN,
  directoryVersion: loaded().version, overrideReason: null, proposalDecisionFingerprint: FP,
  priorCommandId: null, originProposalDecisionRef: null, ...overrides,
})
export const marker = (command, schema = ASSIGNMENT_MARKER, extra = {}) => ({
  id: extra.id ?? 'c-1', author: { accountId: SVC },
  body: { type: 'doc', version: 1, content: [{
    type: 'codeBlock', content: [{ type: 'text', text: canonicalJson({
      marker: schema, commandId: command.commandId, payloadHash: command.payloadHash,
      selectedAccountId: command.selectedAccountId, ...extra,
    }) }],
  }] },
})
export const fake = ({
  reread = issue(YAOLLI, FRESH), comments = [], commentUncertain = false, addCommentError = null,
  hidePostedComments = false, holdAssignee = null, putStatus = 204,
} = {}) => {
  const writes = { assignee: 0, comment: 0 }
  let seen = [...comments]
  let flushCount = 0
  return {
    writes, get flushCount() { return flushCount }, serviceAccountId: SVC,
    flushLedger: async () => { flushCount += 1 },
    setAssignee: async () => {
      writes.flushedBeforeAssignee = flushCount
      writes.assignee += 1
      if (holdAssignee) await holdAssignee
      if (putStatus >= 400) throw Object.assign(new Error('assignee rejected'), { status: putStatus })
      return null
    },
    getIssue: async () => reread,
    getAllIssueComments: async () => seen,
    addComment: async (_c, _k, body) => {
      writes.flushedBeforeComment = flushCount; writes.comment += 1
      if (commentUncertain) throw Object.assign(new Error('timeout'), { type: 'TIMEOUT' })
      if (addCommentError) throw addCommentError
      const created = { id: `c-${writes.comment}`, author: { accountId: SVC }, body }
      if (!hidePostedComments) seen = [...seen, created]
      return created
    },
  }
}
export const depsFor = (jira, store = new Map()) => ({
  directory: loaded(), approval: approval(), directoryBytes: bytes(),
  rosterPolicy: rosterPolicy(), rosterPolicyVersion: hashRosterPolicy(rosterPolicy()),
  store: {
    get: (id) => store.get(id) ?? null,
    put: (record) => { store.set(record.commandId, record); return record },
    all: () => [...store.values()],
  },
  now: () => NOW, serviceAccountId: SVC, pid: 11, ownerId: 'a',
  isProcessAlive: (pid) => pid === 11, outputDir: mkdtempSync(join(tmpdir(), 'assign-a4-')),
  ...jira, jira,
})
export const request = (overrides = {}) => ({
  commandId: 'cmd-1', issueKey: ISSUE, actionKind: 'assign', selectedAccountId: YAOLLI,
  expectedSourceRevision: REV, rosterPolicyVersion: hashRosterPolicy(rosterPolicy()),
  operatorAccountId: XUYIN, directoryVersion: loaded().version, overrideReason: null,
  proposalDecisionFingerprint: FP, ...overrides,
})
export const projections = () => ({
  issueKey: ISSUE, project: 'BCDA', sourceRevision: REV,
  proposalDecision: { disposition: 'accepted', proposedQePOC: { accountId: YAOLLI }, fingerprint: FP },
})
export const commandOf = (overrides = {}) => ({
  commandId: 'cmd-reread', payloadHash: hashAssignmentPayload(payload()), actionKind: 'assign',
  state: 'requested', issueKey: ISSUE, selectedAccountId: YAOLLI, expectedSourceRevision: REV,
  rosterPolicyVersion: hashRosterPolicy(rosterPolicy()), overrideReason: null,
  proposalDecisionFingerprint: FP, originProposalDecisionRef: FP, originAccountId: YAOLLI,
  priorCommandId: null,
  operatorSnapshot: {
    accountId: XUYIN, directoryVersion: loaded().version, source: 'self_selected', verified: false,
  },
  completed: false, resumable: true, assignmentCommand: { selectedAccountId: YAOLLI },
  currentAssignee: null, receipts: [], ...overrides,
})
