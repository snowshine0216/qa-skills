import { join } from 'node:path'
import { persistResolvedHour, readPreviousHourProjection } from './hourProjection.mjs'

export async function fallbackHour({ outputDir, runId, now, error }) {
  const hoursRoot = join(outputDir, 'runtime/hours')
  const previous = await readPreviousHourProjection(hoursRoot)
  if (!previous) throw error
  const projection = { ...previous, health: { ...previous.health,
    status: 'degraded', reason: 'hour_refresh_incomplete', attemptedAt: now,
  } }
  const projectionPath = await persistResolvedHour({
    hoursRoot, runId, resolved: { projection, reused: false },
    ranking: { degraded: true }, rebuild: { degraded: true },
  })
  return {
    result: { status: 'degraded' }, projection, projectionPath, reused: true,
    notification: { receipts: [], skipped: 'incomplete_lanes' },
    failure: { code: 'hour_refresh_incomplete' },
  }
}
