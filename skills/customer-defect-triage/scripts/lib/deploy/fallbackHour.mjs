import { join } from 'node:path'
import { persistResolvedHour, readPreviousHourProjection } from './hourProjection.mjs'

/** Pure: the issue keys a failed hour can name (per-issue ingest or hydration). */
export function failedIssueKeys(error) {
  const keys = [...(error?.issueFailures ?? []).map((failure) => failure.issueKey), error?.issueKey]
  return [...new Set(keys.filter(Boolean))].sort()
}

export async function fallbackHour({ outputDir, runId, now, error }) {
  const issueKeys = failedIssueKeys(error)
  const hoursRoot = join(outputDir, 'runtime/hours')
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
  return {
    result: { status: 'degraded' }, projection, projectionPath, reused: true,
    notification: { receipts: [], skipped: 'incomplete_lanes' },
    failure: { code: 'hour_refresh_incomplete', issueKeys,
      ...(error?.issueFailures ? { issues: error.issueFailures } : {}) },
  }
}
