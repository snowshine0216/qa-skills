// explore.candidates, explore.bombadil-only, explore.replay-rate and explore.live-minutes (qa-test-explore X7b). Pure.
// They read the qa-test-explore `explore_run` records of `task-metric` rows only (the `taskmetrics` source), from
// the record context the skill writes (skills/qa-test-explore/scripts/lib/metrics/context.mjs):
//   explore.candidates     count of CONFIRMED (auto-reduced) replays (context.candidates), one unit per candidate
//   explore.replay-rate    Σ candidates ÷ Σ replays gated (context.replays), one unit per replay; unavailable
//                          NOTHING_TO_MEASURE when no replay was gated
//   explore.bombadil-only  Σ context.bombadil_only (triaged real, not found by the scripted run) over the triaged
//                          runs; an untriaged run (null) lowers coverage (TRIAGE_COVERAGE:k/n), none triaged is
//                          unavailable NOT_TRIAGED, never 0
//   explore.live-minutes   Σ context.live_minutes (each invocation's live minutes: setup, Bombadil runs, replays,
//                          postflight; summary.json liveMinutes)
// No explore record in scope is NO_TASK_METRICS (taskResult.mjs), never 0.
import { catalogEntry } from './catalog.mjs'
import { unit } from './joins.mjs'
import { buildResult } from './result.mjs'
import { gate, shownState, withBase } from './taskResult.mjs'

const SKILL = 'qa-test-explore'
const TASK_TYPE = 'explore_run'

const recordsOf = (rows, ctx) => rows
  .filter((r) => r.lane === 'task-metric' && r.facts?.skill === SKILL && r.facts.taskType === TASK_TYPE)
  .filter((r) => !ctx.unitFilter || ctx.unitFilter(r))

const countOf = (row, key) => {
  const v = row.facts.context?.[key]
  return Number.isSafeInteger(v) && v > 0 ? v : 0
}
const numberOf = (row, key) => (Number.isFinite(row.facts.context?.[key]) ? row.facts.context[key] : null)
const sum = (values) => values.reduce((total, v) => total + v, 0)
const recordUnits = (records, hitOf) => records.map((row) => ({ rowId: row.id, hit: hitOf(row), corrected: false, source: row.source, row }))
const repeat = (n, make) => Array.from({ length: n }, make)
const unitOf = (row, hit, code, text) => unit(row, hit, undefined, { code, text })

// A count or rate over per-replay units, after the no-records gate; buildResult narrows by the filter again (a no-op).
const unitMetric = (id, unitsOf) => (rows, ctx) => {
  const entry = catalogEntry(id)
  const records = recordsOf(rows, ctx)
  return gate(entry, recordUnits(records, () => true), ctx) ?? buildResult(entry, records.flatMap(unitsOf), ctx)
}

const candidateUnits = (row) => repeat(countOf(row, 'candidates'), () => unitOf(row, true, 'confirmed', `CONFIRMED (auto-reduced) candidate of explore run ${row.facts.runId}`))

const replayUnits = (row) => {
  const confirmed = Math.min(countOf(row, 'candidates'), countOf(row, 'replays'))
  return [
    ...repeat(confirmed, () => unitOf(row, true, 'confirmed', `replay confirmed (auto-reduced) in explore run ${row.facts.runId}`)),
    ...repeat(countOf(row, 'replays') - confirmed, () => unitOf(row, false, 'not-confirmed', `replay not confirmed in explore run ${row.facts.runId}`)),
  ]
}

// A sum of one context number over the records that report it; coverage = the records that do.
const contextTotal = (id, { value, none, code }) => (rows, ctx) => {
  const entry = catalogEntry(id)
  const records = recordsOf(rows, ctx)
  const reporting = records.filter((r) => value(r) !== null)
  const units = recordUnits(records, (r) => value(r) !== null)
  const blocked = gate(entry, units, ctx)
  if (blocked) return blocked
  const fields = { k: reporting.length, n: records.length, unitCount: records.length, ...(ctx.includeUnits ? { units } : {}) }
  if (reporting.length === 0) return withBase(entry, { ...fields, state: 'unavailable', reason: none })
  return withBase(entry, { ...fields, ...shownState(entry, ctx, { k: reporting.length, n: records.length, code }), value: sum(reporting.map(value)) })
}

const triagedOnly = (row) => (Number.isSafeInteger(row.facts.context?.bombadil_only) ? countOf(row, 'bombadil_only') : null)

export const EXPLORE_METRICS = Object.freeze({
  'explore.candidates': unitMetric('explore.candidates', candidateUnits),
  'explore.replay-rate': unitMetric('explore.replay-rate', replayUnits),
  'explore.bombadil-only': contextTotal('explore.bombadil-only', { value: triagedOnly, none: 'NOT_TRIAGED', code: 'TRIAGE_COVERAGE' }),
  'explore.live-minutes': contextTotal('explore.live-minutes', { value: (row) => numberOf(row, 'live_minutes'), none: 'LIVE_MINUTES_NOT_REPORTED', code: 'LIVE_MINUTES_COVERAGE' }),
})
