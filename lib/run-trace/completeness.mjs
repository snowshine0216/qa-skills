// The completeness gate — PURE (pinned by tests/tracePurity.test.mjs).
//
// THE GATE MUST NOT BE CIRCULAR. This is the whole point of the step, and the
// easiest thing here to get quietly wrong.
//
// A lost write and a stage that never ran are the SAME ABSENCE in the trace. So
// expectations are taken from TWO independent oracles and never from the trace:
//
//   the pipeline      the caller's PHASE_ORDER, as gate/stage pairs — the
//                     RESERVED row set; every phase renders whether it ran or not
//   cost_events.jsonl written by a DIFFERENT module through a DIFFERENT hook,
//                     and deliberately kept byte-stable (plan decision 14)
//
// The trace supplies EVIDENCE only. `stageExpectations` therefore accepts no
// trace argument at all, which makes the property structural instead of a
// convention a later edit could erode.
//
// The pipeline is a PARAMETER because lib/run-trace/ is shared infrastructure:
// qa-plan-orchestrator owns PHASE_ORDER, qa-browser-test will own a different
// one, and a gate that hard-coded either would be wrong for the other. It also
// keeps this module inside lib/, which the purity walk requires.
//
// TWO THINGS THAT LOOK LIKE FAILURES AND ARE NOT:
//
//   A SPAWN IS A PAUSE. run.sh exits 0 on SPAWN_MANIFEST without calling the
//   close hook, so a spawning phase legitimately shows `open` with no terminal
//   row in BOTH channels. The median run pauses at every one of them. Reading
//   that as a violation makes every live run look broken.
//
//   AN in_progress RUN IS NOT AN INCOMPLETE ONE. It renders
//   `not_yet_evaluated`, never `violations` (plan decision 13). An ABANDONED run
//   is the opposite: it will never progress, so its gaps are findings.
//
// AND ONE THING THAT LOOKS LIKE A REASON TO STAY QUIET AND IS NOT: a run.json
// that could not be read. Because `in_progress` is the one status that suppresses
// every violation type, an unreadable state file used to be the cheapest possible
// way to silence this gate — no `finalized_at` to read, so `in_progress`, so
// nothing reported, on the runs whose state file was destroyed. Such a run is
// `unknown` (status.mjs), `unknown` is evaluable, and the unreadability is itself
// a violation rather than a reason to withhold the others.
import { keyOf, normalizeAttempt } from '../cost-tracker/lifecycle.mjs'
import {
  COMPLETENESS_VIOLATIONS,
  artifactViolations,
  endedKeys,
  healthViolations,
  llmViolations,
  orderViolations,
  runStateViolations,
  stageViolations,
  traceEvidence,
} from './completenessChecks.mjs'
import { isGateEvaluable } from './status.mjs'

export { COMPLETENESS_VIOLATIONS }

const NOT_EVALUABLE = 'a run that has not finished legitimately has open stages and undelivered artifacts, '
  + 'and rendering those as violations makes every live run look broken'

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

// ONLY `start` and `end` open an attempt. qa-plan-orchestrator's
// cost_events.jsonl carries nothing else, but qa-browser-test's events.jsonl —
// the same builders, a different filename — also carries `spawn`,
// `scenario_start`, `scenario_end`, `progress`, `object_start`,
// `review_dispatched` and more. Those are not stage lifecycles, and one of them
// makes the cost of admitting them concrete: `review_dispatched.attempt` counts
// review-dispatch rounds PER DIGEST, so a review stage that opened once would
// sprout a third attempt that never ran, reported forever as untraced.
const LIFECYCLE_KINDS = new Set(['start', 'end'])

function emptyAttempt(stage, attempt) {
  return { attempt, key: keyOf(stage, attempt), ended: false, endLifecycle: null }
}

function costLifecycleEvents(costEvents, stage) {
  return rows(costEvents)
    .filter((event) => event.stage === stage && LIFECYCLE_KINDS.has(event.kind))
    .sort((left, right) => String(left.timestamp ?? '').localeCompare(String(right.timestamp ?? '')))
}

function attemptsFromCost(costEvents, stage) {
  const byAttempt = new Map()
  for (const event of costLifecycleEvents(costEvents, stage)) {
    const attempt = normalizeAttempt(event.attempt)
    const seen = byAttempt.get(attempt) ?? emptyAttempt(stage, attempt)
    // A later start reopens the same attempt: last lifecycle segment wins.
    if (event.kind === 'start') Object.assign(seen, { ended: false, endLifecycle: null })
    if (event.kind === 'end') Object.assign(seen, { ended: true, endLifecycle: event.lifecycle ?? 'close' })
    byAttempt.set(attempt, seen)
  }
  return [...byAttempt.values()].sort((left, right) => left.attempt - right.attempt)
}

const TERMINAL_LIFECYCLES = new Set(['close', 'fail', 'skip'])

function attemptsFromTrace(traceRecords, stage) {
  const byAttempt = new Map()
  for (const record of rows(traceRecords)) {
    if (record.kind !== 'stage' || record.stage !== stage) continue
    const attempt = normalizeAttempt(record.attempt)
    const seen = byAttempt.get(attempt) ?? emptyAttempt(stage, attempt)
    if (TERMINAL_LIFECYCLES.has(record.lifecycle)) {
      Object.assign(seen, { ended: true, endLifecycle: record.lifecycle })
    }
    byAttempt.set(attempt, seen)
  }
  return [...byAttempt.values()].sort((left, right) => left.attempt - right.attempt)
}

const lifecycleSourceOf = (hasCost, hasTrace) => (
  hasCost && hasTrace ? 'cost+trace' : hasCost ? 'cost' : 'trace'
)

/** Pure: display attempts are the union of cost keys and kind=stage trace keys. */
export function displayStageAttempts({ stage, costAttempts = [], traceRecords = [] } = {}) {
  const fromCost = new Map(costAttempts.map((row) => [row.attempt, row]))
  const fromTrace = new Map(attemptsFromTrace(traceRecords, stage).map((row) => [row.attempt, row]))
  return [...new Set([...fromCost.keys(), ...fromTrace.keys()])]
    .sort((left, right) => left - right)
    .map((attempt) => {
      const cost = fromCost.get(attempt)
      const trace = fromTrace.get(attempt)
      return { ...(cost ?? trace), lifecycle_source: lifecycleSourceOf(Boolean(cost), Boolean(trace)) }
    })
}

/**
 * Pure: the reserved row set with the cost tracker's verdict attached — one
 * entry per pipeline phase, in pipeline order, whether or not it ran.
 *
 * Takes NO trace argument. That is the non-circularity guarantee, expressed in
 * the signature rather than in a comment.
 *
 * `post_completion` (plan decision 6) rides through unchanged rather than being
 * acted on here. A stage that never ran already produces no violations — it has
 * no attempts to check — so the flag is not a suppression switch; it is the
 * label that tells a reader (and the workbook) that `repro_report` absent from a
 * finished run is a stage the operator did not ask for, not a gap.
 */
export function stageExpectations({ pipeline = [], costEvents = [] } = {}) {
  return rows(pipeline).map((entry) => {
    const attempts = entry.stage ? attemptsFromCost(costEvents, entry.stage) : []
    return {
      gate: entry.gate ?? null,
      stage: entry.stage ?? null,
      index: Number.isInteger(entry.index) ? entry.index : 0,
      reservation: entry.reservation ?? 'reserved',
      post_completion: entry.post_completion === true,
      ran: attempts.length > 0,
      attempts,
    }
  })
}

/**
 * Pure: `{ verdict, evaluated, reason, violations }` for one run.
 *
 * `verdict` is one of schema.mjs's GATE_VERDICTS, so the result can be written
 * straight into a `gate` trace record without inventing a second vocabulary.
 */
export function checkCompleteness({
  pipeline = [], costEvents = [], traceRecords = [], status = null, traceHealth = null,
  runStateReadFailure = null,
} = {}) {
  if (!isGateEvaluable(status)) {
    return {
      verdict: 'not_yet_evaluated',
      evaluated: false,
      reason: `run status is ${status ?? '(unknown)'}; ${NOT_EVALUABLE}`,
      violations: [],
    }
  }

  const expectations = stageExpectations({ pipeline, costEvents })
  const evidence = traceEvidence(traceRecords)
  const ended = endedKeys(expectations)
  const violations = orderViolations([
    ...stageViolations(expectations, evidence),
    ...artifactViolations(ended, evidence),
    ...llmViolations(ended, evidence),
    ...runStateViolations(runStateReadFailure),
    ...healthViolations(traceHealth),
  ])

  return {
    verdict: violations.length === 0 ? 'pass' : 'fail',
    evaluated: true,
    reason: null,
    violations,
  }
}
