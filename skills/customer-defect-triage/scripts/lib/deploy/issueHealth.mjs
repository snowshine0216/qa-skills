import { postAdaptiveCard } from '../../../../../lib/teams/client.mjs'
import { alertsDue, BI_ISSUE_ALERT_AFTER_HOURS, INCOMPLETE } from '../biIntake/issueFailures.mjs'

/** Pure: the hour's health and result when some BI issues failed but the hour published. */
export function partialHealth(health, issueFailures) {
  if (!issueFailures?.length) return health
  return { ...health, status: 'partial', reason: INCOMPLETE,
    issueKeys: issueFailures.map((f) => f.issueKey).sort(),
    staleKeys: issueFailures.filter((f) => f.consecutiveHours > 1).map((f) => f.issueKey).sort() }
}

export const partialFailure = (issueFailures) => (issueFailures?.length
  ? { failure: { code: INCOMPLETE, issueKeys: issueFailures.map((f) => f.issueKey), issues: issueFailures } }
  : {})

const alertCard = (due) => [
  { type: 'TextBlock', weight: 'Bolder', text: `BI intake: ${due.length} issue(s) failing ${BI_ISSUE_ALERT_AFTER_HOURS}+ hours in a row` },
  ...due.map((f) => ({ type: 'TextBlock', wrap: true,
    text: `${f.issueKey}: ${f.code}, ${f.consecutiveHours} hours since ${f.firstFailedAt} (${f.message})` })),
]

/**
 * I/O: the health alert. A key that has failed BI_ISSUE_ALERT_AFTER_HOURS hours
 * in a row (and every N hours after) is posted once to the Teams webhook. A
 * failed post is recorded, never fatal to the hour.
 */
export async function deliverIssueHealthAlert({ issueFailures, clients = {}, env = process.env }) {
  const due = alertsDue(issueFailures ?? [])
  if (due.length === 0) return { keys: [], sent: false }
  const keys = due.map((f) => f.issueKey)
  const url = env?.TEAMS_WEBHOOK_URL
  const post = clients.postAdaptiveCard ?? (url ? postAdaptiveCard : null)
  if (!post) return { keys, sent: false, skipped: 'no_teams_webhook' }
  try {
    await post(url, alertCard(due), [], [])
    return { keys, sent: true }
  } catch (error) {
    return { keys, sent: false, error: String(error?.message ?? error) }
  }
}
