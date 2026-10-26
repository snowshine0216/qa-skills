import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { reduceLifecycle } from './generation.mjs'
import { isNoProgress14Days, toEpochMs } from './identity.mjs'
import { isOpenCustomerScope } from './customerScope.mjs'
import { deriveMeaningfulProgress } from './progress.mjs'

const clockOf = (projection) => projection?.generatedAt ?? projection?.health?.freshness
  ?? projection?.freshness ?? null
export const noProgressAsOf = clockOf

const inScope = (row) => {
  const project = row.project?.key ?? row.project ?? row.issueKey?.split('-')[0]
  if (![...LIVE_SOURCE_PROJECTS, 'BI'].includes(project)) return false
  if (row.movedOutOfScope || row.status?.statusCategory?.key === 'done') return false
  return !row.scopeAssessment || row.scopeAssessment.verdict === 'in-scope'
}

const retainedCustomerLifecycle = (row) => {
  const history = row.sourceHistory ?? []
  const enteredAt = row.createdAt ?? history.find(event => event.createdAt)?.createdAt ?? row.enteredAt
  const progress = deriveMeaningfulProgress({ enteredAt,
    events: history, observations: row.observations ?? [], commands: row.commands ?? [] })
  // Retained triage entry clocks can reflect cosmetic eligibility changes.
  // When complete history is present, replay its actual progress instead.
  const times = [progress.lastMeaningfulProgressAt, history.length ? null : row.lastMeaningfulProgressAt]
    .filter(value => toEpochMs(value) != null)
  const last = times.toSorted((a, b) => toEpochMs(b) - toEpochMs(a))[0] ?? null
  return { open: true, enteredAt, exitedAt: null, lastMeaningfulProgressAt: last }
}

export const noProgressLifecycle = (row, asOf) => {
  if (!inScope(row)) return null
  if (Object.hasOwn(row, 'affectedCustomers')) {
    if (!isOpenCustomerScope({ ...row, project: row.project ?? row.issueKey?.split('-')[0] })) return null
    if (!row.noProgressSourceHistory?.length) return retainedCustomerLifecycle(row)
  }
  if (row.noProgressSourceHistory?.length) return reduceLifecycle({
    sourceHistory: row.noProgressSourceHistory, observations: row.observations, commands: row.commands, now: asOf,
  })
  if (row.inTriage === false) return null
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
