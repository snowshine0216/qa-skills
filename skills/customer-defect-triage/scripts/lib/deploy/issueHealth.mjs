import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { postAdaptiveCard } from '../../../../../lib/teams/client.mjs'
import { atomicJson } from '../biIntake/store.mjs'
import { alertsDue, BI_ISSUE_ALERT_AFTER_HOURS, INCOMPLETE } from '../biIntake/issueFailures.mjs'

/** Pure: the hour's health when some BI issues failed but the hour published. */
export function partialHealth(health, issueFailures, records = []) {
  if (!issueFailures?.length) return health
  return { ...health, status: 'partial', reason: INCOMPLETE,
    issueKeys: issueFailures.map((f) => f.issueKey).sort(),
    staleKeys: records.filter((record) => record.stale).map((record) => record.issueKey).sort() }
}

export const partialFailure = (issueFailures) => (issueFailures?.length
  ? { failure: { code: INCOMPLETE, issueKeys: issueFailures.map((f) => f.issueKey), issues: issueFailures } }
  : {})

const alertCard = (due) => [
  { type: 'TextBlock', weight: 'Bolder', text: `BI intake: ${due.length} issue(s) failing ${BI_ISSUE_ALERT_AFTER_HOURS}+ hours in a row` },
  ...due.map((f) => ({ type: 'TextBlock', wrap: true,
    text: `${f.issueKey}: ${f.code}, ${f.consecutiveHours} hours since ${f.firstFailedAt} (${f.message})` })),
]

const underTest = (env) => Boolean(process.env.VITEST || env?.VITEST
  || process.env.NODE_ENV === 'test' || env?.NODE_ENV === 'test')

/** I/O: alertedAt per key, at runtime/hours/bi-issue-alerts.json. */
const alertsPath = (outputDir) => join(outputDir, 'runtime/hours/bi-issue-alerts.json')
async function readAlertedAt(path) {
  try { return JSON.parse(await readFile(path, 'utf8')).alertedAt ?? {} } catch { return {} }
}

/**
 * I/O: the health alert. A key is alerted at hour BI_ISSUE_ALERT_AFTER_HOURS of
 * its streak, then at most every 24h while it keeps failing. alertedAt is only
 * recorded after a successful post, so a failed post is retried next hour. Keys
 * that stopped failing are dropped from the record. Without an injected client,
 * nothing is posted under a test runner (VITEST or NODE_ENV=test).
 */
export async function deliverIssueHealthAlert({ outputDir, issueFailures = [], now, clients = {}, env = process.env, io }) {
  const path = alertsPath(outputDir)
  const previous = await readAlertedAt(path)
  const failing = new Set(issueFailures.map((f) => f.issueKey))
  const alertedAt = Object.fromEntries(Object.entries(previous).filter(([key]) => failing.has(key)))
  const due = alertsDue(issueFailures, alertedAt, now)
  const keys = due.map((f) => f.issueKey)
  let outcome = { keys, sent: false }
  if (due.length) {
    const injected = clients.postAdaptiveCard
    const url = env?.TEAMS_WEBHOOK_URL
    if (!injected && underTest(env)) outcome = { keys, sent: false, skipped: 'test_environment' }
    else if (!injected && !url) outcome = { keys, sent: false, skipped: 'no_teams_webhook' }
    else {
      try {
        await (injected ?? postAdaptiveCard)(url, alertCard(due), [], [])
        for (const key of keys) alertedAt[key] = now
        outcome = { keys, sent: true }
      } catch (error) {
        outcome = { keys, sent: false, error: String(error?.message ?? error) }
      }
    }
  }
  if (JSON.stringify(alertedAt) !== JSON.stringify(previous)) await atomicJson(path, { alertedAt }, io)
  return outcome
}
