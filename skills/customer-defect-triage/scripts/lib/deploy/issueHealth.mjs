import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { postAdaptiveCard } from '../../../../../lib/teams/client.mjs'
import { atomicJson } from '../biIntake/store.mjs'
import { alertsDue, BI_ISSUE_ALERT_AFTER_HOURS, INCOMPLETE, withStreaks } from '../biIntake/issueFailures.mjs'

/** Pure: the hour's health when some BI issues failed but the hour published. */
export function partialHealth(health, issueFailures, records = []) {
  if (!issueFailures?.length) return health
  return { ...health, status: 'partial', reason: INCOMPLETE,
    issueKeys: issueFailures.map((f) => f.issueKey).sort(),
    staleKeys: records.filter((record) => record.stale).map((record) => record.issueKey).sort(),
    // failing keys with no previous record to keep (brand-new issues): not in rows at all
    failedKeys: issueFailures.map((f) => f.issueKey)
      .filter((key) => !records.some((record) => record.issueKey === key)).sort() }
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

/** I/O: per-key streaks and alertedAt, at runtime/hours/bi-issue-alerts.json. */
export const healthStatePath = (outputDir) => join(outputDir, 'runtime/hours/bi-issue-alerts.json')
export async function readHealthState(outputDir) {
  try {
    const state = JSON.parse(await readFile(healthStatePath(outputDir), 'utf8'))
    return { alertedAt: state.alertedAt ?? {}, streaks: state.streaks ?? {} }
  } catch { return { alertedAt: {}, streaks: {} } }
}

/** Pure: the previous hour's streaks as a failure list (for withStreaks). */
export const streakList = (state) => Object.entries(state.streaks)
  .map(([issueKey, streak]) => ({ issueKey, ...streak }))

/** Key used for a failed hour that names no issue (search down, auth, ...). */
export const WHOLE_HOUR_KEY = '(whole hour)'

async function postAlert(due, { clients, env }) {
  const keys = due.map((f) => f.issueKey)
  const injected = clients.postAdaptiveCard
  const url = env?.TEAMS_WEBHOOK_URL
  if (!injected && underTest(env)) return { keys, sent: false, skipped: 'test_environment' }
  if (!injected && !url) return { keys, sent: false, skipped: 'no_teams_webhook' }
  try {
    await (injected ?? postAdaptiveCard)(url, alertCard(due), [], [])
    return { keys, sent: true }
  } catch (error) {
    return { keys, sent: false, error: String(error?.message ?? error) }
  }
}

/**
 * I/O: record this hour's failure streaks and send the health alert. Runs on
 * every hour, published or degraded, so a sustained outage still builds its
 * streak. A failure without consecutiveHours is streaked here from the stored
 * state. A key is alerted at hour BI_ISSUE_ALERT_AFTER_HOURS, then at most every
 * 24h while it keeps failing; alertedAt is written only after a successful post,
 * so a failed post is retried next hour. Keys that stopped failing are dropped.
 * Without an injected client nothing is posted under a test runner.
 */
export async function recordIssueHealth({ outputDir, issueFailures = [], now, clients = {}, env = process.env, io }) {
  const state = await readHealthState(outputDir)
  const streaked = issueFailures.every((f) => f.consecutiveHours)
    ? issueFailures : withStreaks(issueFailures, streakList(state), now)
  const failing = new Set(streaked.map((f) => f.issueKey))
  const alertedAt = Object.fromEntries(Object.entries(state.alertedAt).filter(([key]) => failing.has(key)))
  const due = alertsDue(streaked, alertedAt, now)
  const healthAlert = due.length ? await postAlert(due, { clients, env }) : { keys: [], sent: false }
  if (healthAlert.sent) for (const key of healthAlert.keys) alertedAt[key] = now
  const streaks = Object.fromEntries(streaked.map((f) => [f.issueKey,
    { firstFailedAt: f.firstFailedAt, consecutiveHours: f.consecutiveHours, code: f.code }]))
  const next = { alertedAt, streaks }
  if (JSON.stringify(next) !== JSON.stringify(state)) await atomicJson(healthStatePath(outputDir), next, io)
  return { issueFailures: streaked, healthAlert }
}

/** Back-compat name for published hours. */
export const deliverIssueHealthAlert = async (options) => (await recordIssueHealth(options)).healthAlert
