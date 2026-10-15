import { factSet, textBlock } from '../../../../../lib/teams/adaptive-cards.mjs'
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { createMentionEntity } from '../../../../../lib/teams/mentions.mjs'
import { NO_COMMENTS } from '../view/constants.mjs'
import { cssLeadName } from '../notification/css-lead.mjs'
import { issueKindLabel } from '../view/issue-kind.mjs'
import { lookupMentionEntry, mentionApprovalMatches } from '../notification/mention-directory.mjs'

const present = (value) => value != null && value !== ''

const joined = (parts, sep = ' · ') => parts.filter(present).join(sep) || '—'

const channelStamp = (iso) => {
  const date = new Date(iso)
  if (!iso || Number.isNaN(date.getTime())) return '—'
  const pad = (value) => String(value).padStart(2, '0')
  return `${pad(date.getUTCMonth() + 1)}/${pad(date.getUTCDate())}/${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
}

const commentText = (comment) => {
  if (!comment) return NO_COMMENTS
  return joined([comment.excerpt, comment.authorDisplayName, comment.at])
}

const issueTypeText = (notice) => notice.issueType === 'Story'
  ? 'Story · Customer enhancement'
  : (notice.issueType || '—')

const factsOf = (notice) => factSet()
  .add('Company / customers', joined([notice.company, notice.affectedCustomers]))
  .add('Priority / status', joined([
    notice.priority, notice.status, notice.latestStatus ? `Latest status: ${notice.latestStatus}` : null,
  ]))
  .add('Current assignee', notice.assigneeName || 'Unassigned')
  .add('Latest comment', commentText(notice.latestComment))
  .add('Last update', channelStamp(notice.lastUpdate))
  .add('Issue type', issueTypeText(notice))
  .add('Scope verdict', `${notice.scopeVerdict}: ${notice.scopeReason}`)
  .build()

const mentionsOf = (notice, directory, approval) => {
  if (notice.escalated === true || notice.issueType !== 'Defect' || !mentionApprovalMatches(directory, approval)) return []
  const entry = lookupMentionEntry(directory, { displayName: cssLeadName(notice.assigneeName) })
  return entry ? [createMentionEntity(entry.corpEmail, entry.displayName)] : []
}

const mentionBlock = (mentions) => mentions.length === 0
  ? null
  : textBlock(`Mentions: ${mentions.map((mention) => mention.text).join(' ')}`).build()

export const scopeCard = (notice, { directory, approval } = {}) => {
  const mentions = mentionsOf(notice, directory, approval)
  const body = [
    textBlock(issueKindLabel(notice)).bold().attention().large().build(),
    textBlock(`${notice.scopeVerdict} · entered`).subtle().small().build(),
    textBlock(`[${notice.issueKey}](${notice.jiraUrl}) — ${notice.summary ?? ''}`).bold().build(),
    factsOf(notice),
    mentionBlock(mentions),
  ].filter(Boolean)
  const actions = []
  return Object.freeze({
    body: Object.freeze(body),
    actions: Object.freeze(actions),
    mentions: Object.freeze(mentions),
    payload: buildAdaptiveCardPayload(body, actions, mentions),
  })
}
