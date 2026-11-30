// areview.tc-fail-frequency (SPEC D6, T13): which TCs fail again and again, per pipeline. Pure.
// Per (pipeline, TC):
//   failedRounds     distinct roundIds of the TC's failure_triage task-metric rows; for a legacy pipeline-tc row
//                    (areview, no task metrics for its run) the distinct runIds
//   roundsReviewed   the pipeline's distinct rounds: review_run task-metric roundIds, plus the runIds of legacy
//                    rows. This is the denominator: a round counts once whether or not it had failures, and the
//                    TC's job having run in it is not checked (a failing TC is in a round that was reviewed)
//   rate             failedRounds ÷ roundsReviewed
//   lastFailedAt / lastFailedPlatformVersion / lastClass   of the TC's latest failed round (by date, then round id)
//   currentStreak    the pipeline's most recent reviewed rounds, newest first, in which the TC failed, until one
//                    where it did not
//   jira             the Jira key an areview row names, else null
//   tcName           the test title of the newest failed round that records one (context.tc_name, or a legacy
//                    row's title), else null
// The pipeline, platformVersion, from and to filters narrow the rows first, so the denominator narrows with them.
// Sorted by failedRounds, then rate, then pipeline and TC id. `limit` keeps the first N.
import { rowPredicate } from './filters.mjs'
import { dimValues } from './dims.mjs'
import { AREVIEW_ORIGIN, originOf } from '../ledger/origin.mjs'

const pipelineOf = (row) => dimValues(row, 'pipeline')[0]
const isTask = (row, type) => row.lane === 'task-metric' && row.facts?.skill === 'automation-review' && row.facts.taskType === type
// MultiJob parents are never analyzed (SPEC D2): a legacy row the R-NA-MULTIJOB rule left NOT ASSESSED is not a TC.
const isMultiJobParent = (row) => row.facts.rule === 'R-NA-MULTIJOB' && row.facts.triage === 'not-assessed'
const isLegacy = (row) => row.lane === 'pipeline-tc' && originOf(row) === AREVIEW_ORIGIN && row.facts.inSummary !== false
  && typeof row.facts.tc === 'string' && !isMultiJobParent(row)

// A round: { id, date, version }. Newest first by date, then id.
const roundOf = (row) => (row.lane === 'task-metric'
  ? { id: row.facts.roundId, date: row.date, version: row.facts.platformVersion ?? null }
  : { id: row.facts.runId, date: row.date, version: row.facts.platformVersion ?? null })
const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)

const failureOf = (row) => ({ pipeline: pipelineOf(row), tc: row.lane === 'task-metric' ? row.facts.tcId : row.facts.tc, round: roundOf(row), cls: row.lane === 'task-metric' ? row.facts.agentVerdict : row.facts.triage, name: row.facts.tcName ?? null, jira: row.facts.jiraKeys?.[0] ?? null })

// Legacy rows of a run that has task metrics are that run's own records, never counted twice.
const legacyRowsOf = (rows, taskRunIds) => rows.filter(isLegacy).filter((r) => !taskRunIds.has(`${pipelineOf(r)}\u0000${r.facts.runId}`))

const groupBy = (items, keyOf) => Map.groupBy(items, keyOf)

const streakOf = (reviewed, failedIds) => {
  const idx = reviewed.findIndex((round) => !failedIds.has(round.id))
  return idx === -1 ? reviewed.length : idx
}

// Newest round first, so a renamed TC shows its current title.
const byNewestDate = (a, b) => String(b.round.date ?? '').localeCompare(String(a.round.date ?? '')) || String(b.round.id ?? '').localeCompare(String(a.round.id ?? ''))
const nameOf = (failures) => failures.toSorted(byNewestDate).map((f) => f.name).find((n) => typeof n === 'string' && n !== '') ?? null

const entryOf = ([pipeline, tc], failures, reviewed) => {
  const rounds = [...new Map(failures.map((f) => [f.round.id, f])).values()].toSorted((a, b) => newestFirst(a.round, b.round))
  const last = rounds[0]
  return {
    pipeline, tcId: tc, failedRounds: rounds.length, roundsReviewed: reviewed.length, rate: reviewed.length ? rounds.length / reviewed.length : null,
    lastFailedAt: last.round.date, lastFailedPlatformVersion: last.round.version, lastClass: last.cls,
    currentStreak: streakOf(reviewed, new Set(rounds.map((f) => f.round.id))), tcName: nameOf(failures), jira: failures.map((f) => f.jira).find(Boolean) ?? null,
  }
}

const bySignificance = (a, b) => b.failedRounds - a.failedRounds || (b.rate ?? 0) - (a.rate ?? 0) || a.pipeline.localeCompare(b.pipeline) || a.tcId.localeCompare(b.tcId)

/** rows: ledger rows; { filter, keep (an extra row predicate, a breakdown group), limit } → [{ pipeline, tcId, failedRounds, roundsReviewed, rate, lastFailedAt, … }]. */
export const tcFailFrequency = (rows, { filter = {}, keep: extraKeep = null, limit = null } = {}) => {
  const base = rowPredicate(filter)
  const keep = extraKeep ? (row) => base(row) && extraKeep(row) : base
  const kept = rows.filter(keep)
  const runRows = kept.filter((r) => isTask(r, 'review_run'))
  const triage = kept.filter((r) => isTask(r, 'failure_triage'))
  const taskRunIds = new Set(rows.filter((r) => isTask(r, 'review_run') || isTask(r, 'failure_triage')).map((r) => `${pipelineOf(r)}\u0000${r.facts.runId}`))
  const legacy = legacyRowsOf(kept, taskRunIds)
  const reviewedBy = groupBy([...runRows.map((r) => ({ pipeline: pipelineOf(r), round: roundOf(r) })), ...legacy.map((r) => ({ pipeline: pipelineOf(r), round: roundOf(r) }))], (x) => x.pipeline)
  const reviewed = (pipeline) => [...new Map((reviewedBy.get(pipeline) ?? []).map((x) => [x.round.id, x.round])).values()].toSorted(newestFirst)
  const failures = [...triage, ...legacy].map(failureOf).filter((f) => f.tc && f.pipeline !== '—')
  const entries = [...groupBy(failures, (f) => `${f.pipeline}\u0000${f.tc}`).entries()].map(([, list]) => entryOf([list[0].pipeline, list[0].tc], list, reviewed(list[0].pipeline)))
  const sorted = entries.toSorted(bySignificance)
  return limit === null ? sorted : sorted.slice(0, limit)
}
