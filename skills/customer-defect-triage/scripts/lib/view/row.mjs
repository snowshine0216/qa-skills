import { needsSchedulingAttention } from './scheduling.mjs'
import {
  assignmentCommandOf, assignmentPolicyOf, categoryOf, membershipLabel, recentStateOf,
} from './assignment.mjs'
import { latestCommentOf, proposalCopy } from './comment.mjs'
import { affectedCustomersText, latestStatusText } from './presentation.mjs'
import { processingLabel, processorsOf } from './processed.mjs'
import { issueUrl } from './url.mjs'

const named = (value) => (value && typeof value === 'object' ? value.name ?? value.key : value) ?? null

const noProgressCommentOf = (value) => (
  value && typeof value === 'object' ? Object.freeze({ ...value }) : null
)

const assigneeOf = (row) => {
  const assignee = row.currentAssignee
  if (!assignee?.accountId) return null
  return Object.freeze({
    accountId: assignee.accountId,
    displayName: assignee.displayName
      ?? row.identityNames?.[assignee.accountId]
      ?? null,
    team: assignee.team ?? null,
  })
}

export const buildTriageRow = (row, jiraBaseUrl) => Object.freeze({
  issueKey: row.issueKey,
  issueType: row.issueType ?? null,
  customerIssueKind: row.customerIssueKind ?? null,
  scopeAssessment: row.scopeAssessment ?? null,
  originIssueKey: row.originIssueKey ?? row.issueKey,
  currentIssueKey: row.currentIssueKey ?? row.issueKey,
  movedOutOfScope: row.movedOutOfScope === true,
  jiraUrl: issueUrl(jiraBaseUrl, row.currentIssueKey ?? row.issueKey),
  company: row.company ?? null,
  projectName: row.projectName ?? named(row.project),
  projectKey: row.project?.key === 'BI' ? 'BI' : named(row.project),
  summary: row.summary ?? null,
  affectedCustomers: affectedCustomersText(row.affectedCustomers),
  latestStatus: latestStatusText(row.latestStatus),
  category: categoryOf(row),
  membershipLabel: membershipLabel(row),
  needsAttention: needsSchedulingAttention(row),
  priority: named(row.priority),
  status: named(row.status),
  processingEvidenceStatus: row.processingEvidenceStatus ?? null,
  processingLabel: processingLabel(row),
  processedBy: processorsOf(row),
  identityNames: Object.freeze({ ...(row.identityNames ?? {}) }),
  currentAssignee: assigneeOf(row),
  assignmentCommand: assignmentCommandOf(row),
  assignmentPolicy: assignmentPolicyOf(row),
  latestComment: latestCommentOf(row),
  lastUpdate: Object.freeze({ at: row.updatedAt ?? null }),
  noProgressComment: noProgressCommentOf(row.noProgressComment),
  proposal: proposalCopy(row),
  recentState: recentStateOf(row),
  sourceRevision: row.sourceRevision ?? row.updatedAt ?? null,
  proposalDecisionFingerprint: row.proposalDecisionFingerprint ?? row.originProposalDecisionId ?? null,
  originProposalDecisionRef: row.originProposalDecisionRef
    ?? row.originProposalDecisionId
    ?? row.proposalDecisionFingerprint
    ?? null,
})
