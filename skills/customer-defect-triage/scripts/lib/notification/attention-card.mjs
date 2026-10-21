import { factSet, textBlock } from '../../../../../lib/teams/adaptive-cards.mjs'
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { ATTENTION, NO_COMMENTS } from '../view/constants.mjs'
import { isChannelOnlyIssue, issueKindLabel } from '../view/issue-kind.mjs'
import { buildTriageRow } from '../view/row.mjs'
import { resolveAttentionMentionRouting } from './mention-directory.mjs'

const KICKER = `${ATTENTION} · entered`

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

const factsOf = (view, row) => {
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

const titleOf = (view) => `[${view.issueKey}](${view.jiraUrl}) — ${view.summary ?? ''}`

const mentionBlock = (mentions) => mentions.length === 0
  ? null
  : textBlock(`Mentions: ${mentions.map((mention) => mention.text).join(' ')}`).build()

const incompleteRoutingBlock = (routing) => routing.complete ? null
  : textBlock(`Required project lead mention unavailable (${routing.reason}); this alert was not sent.`)
    .attention().build()

export const buildAttentionCard = ({
  row, directory, approval, jiraBaseUrl,
} = {}) => {
  const view = buildTriageRow(row, jiraBaseUrl)
  const routing = resolveAttentionMentionRouting({ row, directory, approval })
  const mentions = routing.mentions
  const body = [
    textBlock(issueKindLabel(row)).bold().attention().large().build(),
    textBlock(KICKER).subtle().small().build(),
    textBlock(titleOf(view)).bold().build(),
    factsOf(view, row),
    mentionBlock(mentions),
    incompleteRoutingBlock(routing),
  ].filter(Boolean)
  const actions = []
  return Object.freeze({
    body: Object.freeze(body),
    actions: Object.freeze(actions),
    mentions: Object.freeze(mentions),
    deliveryBlocked: !routing.complete,
    payload: buildAdaptiveCardPayload(body, actions, mentions),
  })
}
