import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import { canonicalJson } from '../canonical-json.mjs'
import { deriveProcessedBy } from '../owner/processedBy.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster, rosterEligibilityAt } from '../owner/rosterPolicy.mjs'

const approvedRoster = () => {
  const policy = loadEligibleRoster(roster)
  const rosterPolicyHash = hashRosterPolicy(policy)
  return approveEligibleRoster({
    policy,
    approval: {
      schemaVersion: 'customer-defect-triage/final-eligible-roster-approval/v1',
      decision: 'approved',
      approvedBy: 'xuyin',
      approvedAt: '2026-08-06T12:00:00.000Z',
      rosterPolicyVersion: rosterPolicyHash,
      rosterPolicyHash,
      eligibleAccountIds: policy.candidates.filter((row) => row.eligible).map((row) => row.accountId),
    },
  })
}

const commentRow = (item, accountId) => ({
  schemaVersion: 'customer-defect-triage/comment-processor-ledger/v1',
  issueKey: item.issueKey,
  lifecycleGeneration: item.lifecycleGeneration,
  commentId: accountId === item.comment.authorAccountId ? item.comment.commentId : 'operator-only',
  commentCreatedAt: item.comment.commentCreatedAt,
  authorAccountId: accountId,
  evidenceSha256: 'e'.repeat(64),
})

const issueFrom = (item) => ({
  issueKey: item.issueKey,
  project: item.project,
  lifecycleGeneration: item.lifecycleGeneration,
  sourceRevision: '2026-08-05T06:00:00.000Z',
  evidenceComplete: true,
})

export const identityPolicyLeakCount = ({ directory, fixture }) => {
  const item = fixture.processedBy
  if (!item) return 0
  const policy = approvedRoster()
  const candidate = policy.candidates.find((row) => row.accountId === item.comment.authorAccountId)
  const issue = issueFrom(item)
  const input = {
    evidence: [commentRow(item, item.comment.authorAccountId)],
    rosterPolicy: policy,
    issueContext: issue,
    asOf: item.asOf,
  }
  const processed = deriveProcessedBy(input)
  const outsider = deriveProcessedBy({ ...input, evidence: [commentRow(item, 'operator-only-not-roster')] })
  const eligibility = rosterEligibilityAt(candidate, item.comment.commentCreatedAt, issue)
  const stillEligible = rosterEligibilityAt(candidate, item.comment.commentCreatedAt, issue)
  const member = (directory.operators ?? []).some((row) => row.accountId === item.comment.authorAccountId)
  const leaked = canonicalJson(processed) !== canonicalJson(deriveProcessedBy(input))
    || outsider.processedBy.length !== 0
    || eligibility !== stillEligible
    || eligibility !== 'eligible'
    || !member
  return leaked ? 1 : 0
}
