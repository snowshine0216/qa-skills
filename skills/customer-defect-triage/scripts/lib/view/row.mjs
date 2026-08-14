import {
  assignmentCommandOf, assignmentPolicyOf, categoryOf, membershipLabel, recentStateOf,
} from './assignment.mjs'
import { latestCommentOf, proposalCopy } from './comment.mjs'
import { processorsOf } from './processed.mjs'
import { issueUrl } from './url.mjs'

const named = (value) => (value && typeof value === 'object' ? value.name ?? value.key : value) ?? null

export const buildTriageRow = (row, jiraBaseUrl) => Object.freeze({
  issueKey: row.issueKey,
  jiraUrl: issueUrl(jiraBaseUrl, row.issueKey),
  company: row.company ?? null,
  summary: row.summary ?? null,
  category: categoryOf(row),
  membershipLabel: membershipLabel(row),
  priority: named(row.priority),
  status: named(row.status),
  processingEvidenceStatus: row.processingEvidenceStatus ?? null,
  processedBy: processorsOf(row),
  currentAssignee: row.currentAssignee ?? null,
  assignmentCommand: assignmentCommandOf(row),
  assignmentPolicy: assignmentPolicyOf(row),
  latestComment: latestCommentOf(row),
  lastUpdate: Object.freeze({ at: row.updatedAt ?? null }),
  proposal: proposalCopy(row),
  recentState: recentStateOf(row),
  sourceRevision: row.sourceRevision ?? row.updatedAt ?? null,
  proposalDecisionFingerprint: row.proposalDecisionFingerprint ?? row.originProposalDecisionId ?? null,
  originProposalDecisionRef: row.originProposalDecisionRef
    ?? row.originProposalDecisionId
    ?? row.proposalDecisionFingerprint
    ?? null,
})
