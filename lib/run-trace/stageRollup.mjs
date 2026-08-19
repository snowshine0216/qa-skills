// Per-stage rollup — PURE (pinned by tests/tracePurity.test.mjs).
//
// The reserved row set is still stageExpectations. Display attempts are the
// union of those cost attempts and kind=stage trace keys, labeled with
// lifecycle_source. Completeness stays cost-only.
//
// A cost-seen, untraced stage remains `untraced`. A trace-only stage is
// executed, with outcome from the trace lifecycle.
//
// `paused` is a first-class outcome. run.sh exits 0 on SPAWN_MANIFEST without
// calling the close hook, so the median run ends every spawning phase this way.
import { keyOf } from '../cost-tracker/lifecycle.mjs'
import { displayStageAttempts, stageExpectations } from './completeness.mjs'
import { foldLlmRecords } from './llm.mjs'

export const STAGE_OUTCOMES = Object.freeze(['not_reserved', 'not_run', 'untraced', 'paused', 'closed', 'failed', 'skipped'])

const OUTCOME_BY_END = { close: 'closed', fail: 'failed', skip: 'skipped' }
const EMPTY_STEPS = { ok: 0, failed: 0, skipped: 0, halted: 0 }

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

// Same restriction stageExpectations applies, and for the same reason: a
// qa-browser-test `spawn` or `progress` row carries a stage and an attempt but
// is not a lifecycle, so timing it would date an attempt off an event that
// neither opened nor ended it.
const LIFECYCLE_KINDS = new Set(['start', 'end'])

function costClock(costEvents) {
  const clock = new Map()
  const events = rows(costEvents).filter((event) => event.stage && LIFECYCLE_KINDS.has(event.kind))
    .sort((left, right) => String(left.timestamp ?? '').localeCompare(String(right.timestamp ?? '')))
  for (const event of events) {
    const key = keyOf(event.stage, event.attempt)
    const seen = clock.get(key) ?? { opened_at: null, ended_at: null }
    if (event.kind === 'start') Object.assign(seen, { opened_at: seen.opened_at ?? event.timestamp ?? null, ended_at: null })
    if (event.kind === 'end') seen.ended_at = event.timestamp ?? null
    clock.set(key, seen)
  }
  return clock
}

// Keyed by <stage>::<attempt>, so a duplicate `open` from a resumed attempt
// folds into the same bucket instead of doubling a count.
function evidenceByKey(traceRecords) {
  const byKey = new Map()
  const bucket = (key) => {
    if (!byKey.has(key)) {
      byKey.set(key, {
        traced: false,
        timing: { opened_at: null, ended_at: null },
        steps: { ...EMPTY_STEPS },
        gates: { pass: 0, fail: 0, not_yet_evaluated: 0 },
        artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 },
        artifact_rows: new Map(),
      })
    }
    return byKey.get(key)
  }

  for (const record of rows(traceRecords)) {
    const at = bucket(keyOf(record.stage, record.attempt))
    if (record.kind === 'stage') {
      at.traced = true
      if (record.lifecycle === 'open' && !at.timing.opened_at) at.timing.opened_at = record.ts ?? null
      if (['close', 'fail', 'skip'].includes(record.lifecycle)) at.timing.ended_at = record.ts ?? null
    }
    if (record.kind === 'step' && at.steps[record.status] !== undefined) at.steps[record.status] += 1
    if (record.kind === 'gate' && at.gates[record.verdict] !== undefined) at.gates[record.verdict] += 1
    if (record.kind === 'io' && record.path) mergeIo(at.artifact_rows, record)
  }

  for (const evidence of byKey.values()) evidence.artifacts = countIo(evidence.artifact_rows)

  for (const call of foldLlmRecords(rows(traceRecords))) {
    const at = bucket(keyOf(call.stage, call.attempt))
    at.llm_calls = at.llm_calls ?? { total: 0, without_output: 0 }
    at.llm_calls.total += 1
    if (call.lifecycle === 'dispatched') at.llm_calls.without_output += 1
  }

  return byKey
}

const ioKey = (record) => `${record.direction}\u0000${record.path}`

function mergeIo(byDirectionPath, record) {
  const key = ioKey(record)
  const previous = byDirectionPath.get(key) ?? {
    direction: record.direction,
    path: record.path,
    declared: false,
    present: null,
    relocated_to: null,
  }
  const relocation = typeof record.relocated_to === 'string' && record.relocated_to.trim()
    ? record.relocated_to.trim()
    : null
  byDirectionPath.set(key, {
    ...previous,
    declared: previous.declared || record.declared === true,
    present: typeof record.present === 'boolean' ? record.present : previous.present,
    relocated_to: record.present === true ? null : (relocation ?? previous.relocated_to),
  })
}

function countIo(byDirectionPath) {
  const result = { declared_in: 0, declared_out: 0, missing_out: 0 }
  const rows = [...byDirectionPath.values()]
  const outputs = new Map(rows.filter((row) => row.direction === 'out').map((row) => [row.path, row]))
  const resolves = (path, visited = new Set()) => {
    if (visited.has(path)) return false
    const row = outputs.get(path)
    if (!row) return false
    if (row.present === true) return true
    if (!row.relocated_to || row.relocated_to === path) return false
    return resolves(row.relocated_to, new Set(visited).add(path))
  }
  for (const row of rows.filter((candidate) => candidate.declared)) {
    if (row.direction === 'in') result.declared_in += 1
    if (row.direction !== 'out') continue
    result.declared_out += 1
    if (row.present === false && !resolves(row.path)) result.missing_out += 1
  }
  return result
}

function elapsedMs(from, to) {
  const start = Date.parse(String(from ?? ''))
  const end = Date.parse(String(to ?? ''))
  return Number.isFinite(start) && Number.isFinite(end) ? end - start : null
}

function attemptRow(attempt, clock, evidence) {
  const costTiming = clock.get(attempt.key)
  const seen = evidence.get(attempt.key) ?? {}
  const traceTiming = seen.timing ?? { opened_at: null, ended_at: null }
  const costOpened = costTiming?.opened_at ?? null
  const costEnded = costTiming?.ended_at ?? null
  const timing = {
    opened_at: costOpened ?? traceTiming.opened_at,
    ended_at: costEnded ?? traceTiming.ended_at,
  }
  const usedFallback = Boolean(costTiming)
    && ((!costOpened && traceTiming.opened_at) || (!costEnded && traceTiming.ended_at))
  const timingSource = usedFallback
    ? 'cost+trace_fallback'
    : (costOpened || costEnded ? 'cost' : (traceTiming.opened_at || traceTiming.ended_at ? 'trace' : 'unavailable'))
  const outcome = attempt.ended ? (OUTCOME_BY_END[attempt.endLifecycle] ?? 'closed') : 'paused'

  return {
    attempt: attempt.attempt,
    key: attempt.key,
    outcome: seen.traced ? outcome : 'untraced',
    traced: Boolean(seen.traced),
    opened_at: timing.opened_at,
    ended_at: timing.ended_at,
    duration_ms: elapsedMs(timing.opened_at, timing.ended_at),
    timing_source: timingSource,
    lifecycle_source: attempt.lifecycle_source ?? null,
    steps: seen.steps ?? { ...EMPTY_STEPS },
    gates: seen.gates ?? { pass: 0, fail: 0, not_yet_evaluated: 0 },
    artifacts: seen.artifacts ?? { declared_in: 0, declared_out: 0, missing_out: 0 },
    llm_calls: seen.llm_calls ?? { total: 0, without_output: 0 },
  }
}

/**
 * Pure: one row per pipeline phase, in pipeline order. Display attempts are
 * the cost/trace union; the stage outcome is the LAST attempt's.
 */
export function rollupStages({ pipeline = [], costEvents = [], traceRecords = [] } = {}) {
  const clock = costClock(costEvents)
  const evidence = evidenceByKey(traceRecords)

  return stageExpectations({ pipeline, costEvents }).map((expectation) => {
    const attempts = displayStageAttempts({
      stage: expectation.stage, costAttempts: expectation.attempts, traceRecords,
    }).map((attempt) => attemptRow(attempt, clock, evidence))
    return {
      gate: expectation.gate,
      stage: expectation.stage,
      index: expectation.index,
      reservation: expectation.reservation,
      post_completion: expectation.post_completion === true,
      ran: attempts.length > 0,
      outcome: expectation.reservation === 'not_reserved'
        ? 'not_reserved'
        : attempts.length > 0 ? attempts[attempts.length - 1].outcome : 'not_run',
      attempts,
    }
  })
}

// ---------------------------------------------------------------------------
// The unit grain (B2, plan decision 4).
//
// A qa-browser-test `execution` stage is one stage row and dozens of units, so
// the run's most expensive section is also its least specific without this.
// Keyed on the PAIR (stage, unit): an object named `u1` and a scenario named
// `u1` are unrelated pieces of work, and merging them would attribute one's
// tokens to the other.
//
// Deliberately NOT taken from a reserved row set the way stages are. There is no
// oracle for "which units should exist" that is independent of the trace —
// task.json's scenario list is written by the same pipeline — so this section
// reports what ran and makes no completeness claim. The gate is not extended to
// units, and must not be from this data.

const unitKey = (record) => `${record.stage}::${record.unit}`

function emptyUnitRow(record) {
  return {
    stage: record.stage,
    unit: record.unit,
    attempt: record.attempt,
    generation: null,
    steps: { ...EMPTY_STEPS },
    llm: null,
  }
}

/** Pure: one row per (stage, unit), in first-seen order. */
export function rollupUnits({ traceRecords = [] } = {}) {
  const byUnit = new Map()
  const bucket = (record) => {
    const key = unitKey(record)
    if (!byUnit.has(key)) byUnit.set(key, emptyUnitRow(record))
    return byUnit.get(key)
  }

  for (const record of rows(traceRecords)) {
    if (!record.unit || (record.kind !== 'step' && record.kind !== 'llm')) continue
    const row = bucket(record)
    if (record.kind === 'step' && row.steps[record.status] !== undefined) row.steps[record.status] += 1
    if (Number.isInteger(record.unit_generation)) row.generation = record.unit_generation
  }

  for (const call of foldLlmRecords(rows(traceRecords).filter((record) => record.unit))) {
    bucket(call).llm = call
  }

  return [...byUnit.values()]
}
