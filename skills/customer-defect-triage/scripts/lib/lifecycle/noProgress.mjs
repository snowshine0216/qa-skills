import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { reduceLifecycle } from './generation.mjs'
import { isNoProgress14Days, toEpochMs } from './identity.mjs'

const clockOf = (projection) => projection?.generatedAt ?? projection?.health?.freshness
  ?? projection?.freshness ?? null
export const noProgressAsOf = clockOf

const inScope = (row) => {
  const project = row.project?.key ?? row.project ?? row.issueKey?.split('-')[0]
  if (![...LIVE_SOURCE_PROJECTS, 'BI'].includes(project)) return false
  if (row.movedOutOfScope || row.status?.statusCategory?.key === 'done') return false
  return !row.scopeAssessment || row.scopeAssessment.verdict === 'in-scope'
}

export const noProgressLifecycle = (row, asOf) => {
  if (!inScope(row) || row.inTriage === false) return null
  if (Array.isArray(row.sourceHistory) && row.sourceHistory.length > 0) return reduceLifecycle({
    sourceHistory: row.sourceHistory, observations: row.observations, commands: row.commands, now: asOf,
  })
  const entered = toEpochMs(row.enteredAt)
  const progress = toEpochMs(row.lastMeaningfulProgressAt)
  const baseline = Math.max(entered ?? -Infinity, progress ?? -Infinity)
  return {
    enteredAt: row.enteredAt ?? null, exitedAt: row.exitedAt ?? null,
    open: row.inTriage === true && !row.exitedAt,
    lastMeaningfulProgressAt: Number.isFinite(baseline) ? new Date(baseline).toISOString() : null,
  }
}

export const noProgressRows = (projection) => {
  const asOf = clockOf(projection)
  return (projection?.rows ?? []).flatMap((row) => {
    const lifecycle = noProgressLifecycle(row, asOf)
    const open = lifecycle?.open ?? (lifecycle?.enteredAt != null && lifecycle?.exitedAt == null)
    if (!open || !isNoProgress14Days({ lastMeaningfulProgressAt: lifecycle.lastMeaningfulProgressAt, now: asOf })) return []
    return [{ ...row, lastMeaningfulProgressAt: lifecycle.lastMeaningfulProgressAt,
      inactivityDays: Math.floor((Date.parse(asOf) - Date.parse(lifecycle.lastMeaningfulProgressAt)) / 86_400_000) }]
  })
}
