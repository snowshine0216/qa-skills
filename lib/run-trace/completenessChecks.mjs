// The individual completeness checks — PURE. Split out of completeness.mjs to
// keep that module at the one thing worth reading first: the expectations are
// taken from the pipeline and cost_events.jsonl, and never from the trace.
//
// Everything here consumes EVIDENCE (the trace) against an EXPECTATION already
// computed elsewhere. Nothing in this file may widen the expectation set — that
// is the property the whole gate rests on — which is why it takes expectations
// as an argument and has no way to produce one.
import { keyOf } from '../cost-tracker/lifecycle.mjs'
import { foldLlmRecords } from './llm.mjs'

export const COMPLETENESS_VIOLATIONS = Object.freeze([
  'untraced_stage',
  'unclosed_stage',
  'missing_declared_artifact',
  'llm_call_without_output',
  'trace_write_loss',
  'unparsable_trace_line',
])

const TERMINAL_TRACE_LIFECYCLES = new Set(['close', 'fail', 'skip'])

const rows = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

const violation = (type, expectation, attempt, detail) => ({
  type,
  gate: expectation.gate,
  stage: expectation.stage,
  attempt: attempt?.attempt ?? null,
  index: expectation.index,
  detail,
})

/**
 * Pure: what the trace says, KEYED by `<stage>::<attempt>`.
 *
 * Keyed and not counted: a resumed attempt re-enters beginPhaseTrace and appends
 * a SECOND `open` for the same key, so counting rows would call every resume a
 * fault. Sets collapse the duplicate for free.
 */
export function traceEvidence(traceRecords) {
  const opened = new Set()
  const terminated = new Set()
  // Folded per `(key, path)`, last record wins. An attempt that RETRIED
  // re-declares the same output on every round, so its early `present: false`
  // rows are where the pipeline was, not what the run did — the same argument
  // `endedKeys` makes across a stage boundary, applied within one attempt. Read
  // as six independent facts, BCIN-8194's six records for qa_plan_final.md
  // reported four missing artifacts for a file that is on disk.
  const declaredOut = new Map()
  // A declared output that MOVED is not a broken promise. Rejected validation
  // rounds rename their output to a `.rejected-<ts>` sibling by design, and the
  // archival re-declares the new path — see the qa-plan-orchestrator's
  // archiveFailedRoundOutputs. Collected across the whole trace rather than
  // checked inline, because the relocation record may be written after the
  // declaration it supersedes.
  const relocated = new Set()

  for (const record of rows(traceRecords)) {
    const key = keyOf(record.stage, record.attempt)
    if (record.kind === 'stage' && record.lifecycle === 'open') opened.add(key)
    if (record.kind === 'stage' && TERMINAL_TRACE_LIFECYCLES.has(record.lifecycle)) terminated.add(key)
    if (record.kind === 'io' && record.relocated_to) relocated.add(record.path)
    // A non-boolean `present` is "not recorded", which supersedes nothing.
    if (record.kind === 'io' && record.direction === 'out' && record.declared === true
      && typeof record.present === 'boolean') {
      declaredOut.set(JSON.stringify([key, record.path]), { key, path: record.path, present: record.present })
    }
  }

  return {
    opened,
    terminated,
    declaredOut: [...declaredOut.values()]
      .filter((row) => row.present === false && !relocated.has(row.path))
      .map(({ key, path }) => ({ key, path })),
    calls: foldLlmRecords(rows(traceRecords)),
  }
}

/**
 * Pure: attempts the cost tracker says ENDED, keyed.
 *
 * The artifact and llm checks are both scoped to these. Before a stage ends,
 * "the declared output is missing" is not yet a fact about the run — it is just
 * where the pipeline currently is.
 */
export function endedKeys(expectations) {
  const map = new Map()
  for (const expectation of expectations) {
    for (const attempt of expectation.attempts) {
      if (attempt.ended) map.set(attempt.key, { expectation, attempt })
    }
  }
  return map
}

export function stageViolations(expectations, evidence) {
  return expectations.flatMap((expectation) => expectation.attempts.flatMap((attempt) => {
    if (!evidence.opened.has(attempt.key) && !evidence.terminated.has(attempt.key)) {
      return [violation('untraced_stage', expectation, attempt,
        `cost_events records ${attempt.key} but the trace has no stage record for it`)]
    }
    // Not-ended is a PAUSE — run.sh exits 0 on SPAWN_MANIFEST without calling
    // the close hook — and the two channels agreeing on it is health.
    if (attempt.ended && !evidence.terminated.has(attempt.key)) {
      return [violation('unclosed_stage', expectation, attempt,
        `cost_events records a ${attempt.endLifecycle} for ${attempt.key}; the trace never terminated it`)]
    }
    return []
  }))
}

export function artifactViolations(ended, evidence) {
  return evidence.declaredOut.flatMap(({ key, path }) => {
    const scope = ended.get(key)
    return scope
      ? [violation('missing_declared_artifact', scope.expectation, scope.attempt,
        `${key} declared the output ${path} and it is not on disk`)]
      : []
  })
}

export function llmViolations(ended, evidence) {
  return evidence.calls.flatMap((call) => {
    const scope = ended.get(keyOf(call.stage, call.attempt))
    return scope && call.lifecycle === 'dispatched'
      ? [violation('llm_call_without_output', scope.expectation, scope.attempt,
        `${call.call_id} was dispatched and no process ever recorded a completion for it`)]
      : []
  })
}

// The sticky flag is written by stickyFlag.mjs into run.json — a DIFFERENT file
// through a DIFFERENT module — precisely so a dead trace channel can still
// report its own death. Unparsable lines are counted by the READER, for the
// same reason: a truncated tail is invisible from inside the records that
// survived it.
export function healthViolations(traceHealth) {
  const failures = rows(traceHealth?.writeFailures)
  const unparsable = Number(traceHealth?.unparsableLines) || 0
  const bare = { gate: null, stage: null, index: Number.MAX_SAFE_INTEGER }

  return [
    ...failures.map((failure) => violation('trace_write_loss', bare, null,
      `run.json records a trace write failure: ${failure.reason ?? '(no reason recorded)'}`)),
    ...(unparsable > 0
      ? [violation('unparsable_trace_line', bare, null,
        `${unparsable} trace line(s) could not be parsed; each one is a lost record`)]
      : []),
  ]
}

const RANK = new Map(COMPLETENESS_VIOLATIONS.map((type, index) => [type, index]))

/** Pure: pipeline order, then attempt, then type, then detail. Never input order. */
export function orderViolations(violations) {
  return [...violations].sort((left, right) => (
    left.index - right.index
    || (left.attempt ?? 0) - (right.attempt ?? 0)
    || RANK.get(left.type) - RANK.get(right.type)
    || left.detail.localeCompare(right.detail)
  ))
}
