import { processNoProgressReminder } from '../notification/reminder/service.mjs'
import { join } from 'node:path'
import { persistResolvedHour, readPreviousHourProjection } from './hourProjection.mjs'
import { recordIssueHealth, WHOLE_HOUR_KEY } from './issueHealth.mjs'

/** Pure: the issue keys a failed hour can name (per-issue ingest or hydration). */
export function failedIssueKeys(error) {
  const keys = [...(error?.issueFailures ?? []).map((failure) => failure.issueKey), error?.issueKey]
  return [...new Set(keys.filter(Boolean))].sort()
}

const hourFailures = (error, issueKeys) => error?.issueFailures?.length ? error.issueFailures
  : (issueKeys.length ? issueKeys : [WHOLE_HOUR_KEY]).map((issueKey) => ({ issueKey,
    code: 'hour_refresh_incomplete', message: String(error?.message ?? error) }))

export async function fallbackHour({ outputDir, runId, now, error, clients, env, ...reminderOptions }) {
  const issueKeys = failedIssueKeys(error)
  const hoursRoot = join(outputDir, 'runtime/hours')
  // A degraded hour writes no BI snapshot, but it still extends the failure streaks
  // (per key, or WHOLE_HOUR_KEY) so a sustained outage alerts at hour 3.
  const { issueFailures, healthAlert } = await recordIssueHealth({ outputDir,
    issueFailures: hourFailures(error, issueKeys), now, clients, env })
  const previous = await readPreviousHourProjection(hoursRoot)
  if (!previous) throw error
  const projection = { ...previous, health: { ...previous.health,
    status: 'degraded', reason: 'hour_refresh_incomplete', attemptedAt: now,
    ...(issueKeys.length ? { issueKeys } : {}),
  } }
  const projectionPath = await persistResolvedHour({
    hoursRoot, runId, resolved: { projection, reused: false },
    ranking: { degraded: true }, rebuild: { degraded: true },
  })
  const reminder = await processNoProgressReminder({ ...reminderOptions, outputDir, now, clients, env,
    projection, reused: true })
  return {
    result: { status: 'degraded' }, projection, projectionPath, reused: true,
    notification: { receipts: [], skipped: 'incomplete_lanes', healthAlert, reminder },
    failure: { code: 'hour_refresh_incomplete', issueKeys, issues: issueFailures },
  }
}
