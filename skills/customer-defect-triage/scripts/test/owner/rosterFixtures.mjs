import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CANDIDATE_ACCOUNT_IDS, SOURCE_REVISION } from './fixtures.mjs'

export const APPROVED_AT = '2026-08-06T12:00:00.000Z'
export const EFFECTIVE_FROM = '2020-01-01T00:00:00.000Z'
export const EFFECTIVE_UNTIL = '2099-01-01T00:00:00.000Z'
export const EXACT_PROJECTS = Object.freeze(['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'])

export const commentEvidence = ({
  commentId,
  accountId,
  created,
  issueKey = 'BCFR-201',
  lifecycleGeneration = 1,
  evidenceSha256 = `${commentId}-sha256`.padEnd(64, '0'),
}) => ({
  schemaVersion: 'customer-defect-triage/comment-processor-ledger/v1',
  candidateCommit: 'a'.repeat(40),
  candidateTree: 'b'.repeat(40),
  issueKey,
  lifecycleGeneration,
  commentId,
  commentCreatedAt: created,
  authorAccountId: accountId,
  authorAccountType: accountId ? 'atlassian' : null,
  authorMissingState: accountId ? null : 'missing',
  evidenceSha256,
  sourceRevision: SOURCE_REVISION,
  sourcePolicyVersion: 'customer-defect-source-v2',
  redactionProfileVersion: 'customer-defect-redaction-v2',
  asOfCutoff: '2026-08-06T00:00:00.000Z',
  observedAt: created,
})

export const assignmentEvidence = ({
  eventId = 'hist-assign',
  toValue,
  issueKey = 'BCFR-206',
  lifecycleGeneration = 2,
}) => ({
  schemaVersion: 'customer-defect-triage/pre-roster-evidence/v1',
  evidenceKind: 'assignment',
  candidateCommit: 'a'.repeat(40),
  candidateTree: 'b'.repeat(40),
  issueKey,
  lifecycleGeneration,
  eventId,
  eventCreatedAt: '2026-08-05T03:00:00.000Z',
  actorAccountId: 'actor-1',
  actorAccountType: 'atlassian',
  actorMissingState: null,
  fieldId: 'assignee',
  fromValue: 'old-assignee',
  toValue,
  sourceRevision: SOURCE_REVISION,
  sourcePolicyVersion: 'customer-defect-source-v2',
  redactionProfileVersion: 'customer-defect-redaction-v2',
  asOfCutoff: '2026-08-06T00:00:00.000Z',
  observedAt: '2026-08-05T03:00:00.000Z',
  evidenceSha256: `${eventId}-sha256`.padEnd(64, '0'),
})

export const issueContext = (overrides = {}) => ({
  issueKey: 'BCFR-201',
  project: 'BCFR',
  lifecycleGeneration: 1,
  sourceRevision: SOURCE_REVISION,
  membershipReason: 'escalated',
  currentAssignee: CANDIDATE_ACCOUNT_IDS.xuyin,
  evidenceComplete: true,
  ...overrides,
})

export const validApproval = ({ policy, hashRosterPolicy }) => {
  const rosterPolicyHash = hashRosterPolicy(policy)
  return {
    schemaVersion: 'customer-defect-triage/final-eligible-roster-approval/v1',
    decision: 'approved',
    approvedBy: 'xuyin',
    approvedAt: APPROVED_AT,
    rosterPolicyVersion: rosterPolicyHash,
    rosterPolicyHash,
    eligibleAccountIds: policy.candidates
      .filter((row) => row.eligible)
      .map((row) => row.accountId),
  }
}

export const writeApproval = async (approval) => {
  const directory = await mkdtemp(join(tmpdir(), 'roster-approval-'))
  const path = join(directory, 'final-eligible-roster.json')
  await writeFile(path, `${JSON.stringify(approval, null, 2)}\n`)
  return { directory, path }
}
