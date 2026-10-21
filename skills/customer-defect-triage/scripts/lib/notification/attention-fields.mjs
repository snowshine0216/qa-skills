import { factSet } from '../../../../../lib/teams/adaptive-cards.mjs'
import { NO_COMMENTS } from '../view/constants.mjs'
import { isChannelOnlyIssue } from '../view/issue-kind.mjs'

const present = (value) => value != null && value !== ''

const joined = (parts, sep = ' · ') => parts.filter(present).join(sep) || '—'

const commentText = (comment) => {
  if (!comment || comment.copy === NO_COMMENTS) return NO_COMMENTS
  const copy = joined([comment.excerpt, comment.authorDisplayName, comment.at])
  return copy === '—' ? NO_COMMENTS : copy
}

const proposalText = (proposal, row) => {
  const copy = proposal?.copy ?? 'No proposal'
  const why = proposal?.why ?? row?.proposalWhy?.sentence
  return why ? `${copy}\n${why}` : copy
}

const statusText = (view) => {
  const latest = view.latestStatus ? `Latest status: ${view.latestStatus}` : null
  return joined([view.priority, view.status, latest])
}

export const attentionFacts = (view, row) => {
  const facts = factSet()
  .add('Company / customers', joined([view.company, view.affectedCustomers]))
  .add('Priority / status', statusText(view))
  .add('Current assignee', view.currentAssignee?.displayName || 'Unassigned')
  .add('Latest comment', commentText(view.latestComment))
  .add('Last update', view.lastUpdate?.at ?? '—')
  .add('Category', joined([view.membershipLabel, view.category]))
  const withProposal = isChannelOnlyIssue(row)
    ? facts
    : facts.add('AI proposal', proposalText(view.proposal, row))
  return (view.scopeAssessment
    ? withProposal.add('Issue type', joined([view.issueType, view.customerIssueKind === 'enhancement' ? 'Customer enhancement' : null]))
      .add('Scope Verdict', `${view.scopeAssessment.verdict}: ${view.scopeAssessment.reason}`)
    : withProposal).build()
}

export const attentionTitle = (view) => `[${view.issueKey}](${view.jiraUrl}) — ${view.summary ?? ''}`
