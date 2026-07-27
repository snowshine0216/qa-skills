// The shared `step` recorder every converted silent-failure site writes
// through — the S4 counterpart to S3's cli/phaseTrace.mjs (stages) and
// postValidate/validationTrace.mjs (gates).
//
// It exists for one reason that is easy to get wrong by hand: a step record
// only means something if it JOINS the stage rows S3 already writes. That join
// is `<stage>::<attempt>`, and the attempt must come from
// resolveTraceAttempt — which reads the open cost event run.sh wrote before
// invoking node — never from a counter invented here and never from a default
// of 1. phase0 is not round-tracked, so a hard-coded 1 would look correct in
// every normal run and diverge in exactly the resumed ones, which are the runs
// worth tracing.
//
// Records are built through lib/run-trace/events.mjs, never as object
// literals: a record failing validateRecord is REFUSED by the writer, and a
// refusal is itself a trace loss.
//
// Everything here is async, because resolveTraceAttempt reads the run dir.
// That is a real constraint on what S4 could convert — traceStep deliberately
// keeps a synchronous call synchronous, and promoting a sync
// `catch { return null }` site to a promise would change caller behaviour, the
// one thing instrumentation is not allowed to do. No site converted in S4 is
// synchronous. A future sync target needs a sync attempt source first.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace, traceStep } from '../../../../../lib/run-trace/writer.mjs'
import { buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'

function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `non-Error thrown: ${String(error)}`
}

/**
 * Record one named sub-call outcome. Never throws — a lost record must never
 * be the thing that breaks a run (plan blind spot 10). The silence that buys
 * is paid for by lib/run-trace/stickyFlag.mjs, which the writer already wires.
 */
export async function recordStep(runDir, { phaseId, name, status, reason = null, durationMs = null } = {}) {
  try {
    await appendTrace(runDir, buildStepRecord({
      stage: phaseId,
      attempt: await resolveTraceAttempt(runDir, phaseId),
      timestamp: nowIso(),
      name,
      status,
      reason,
      durationMs,
    }))
  } catch (error) {
    // Same prefix and stream as the writer's own WARN, so a lost step reads
    // identically to a lost trace write in the persisted phase log.
    console.log(`WARN [run-trace] ${runDir}: step ${name} for ${phaseId} not written (${error.message})`)
  }
}

/** Record a caught error as a failed step. `context` names what was being attempted. */
export async function recordFailedStep(runDir, { phaseId, name, error, context = '' } = {}) {
  const detail = describeError(error)
  await recordStep(runDir, {
    phaseId,
    name,
    status: 'failed',
    reason: context ? `${context}: ${detail}` : detail,
  })
}

/**
 * Wrap a call whose RETURNED value already discriminates its own outcome, and
 * classify it into a step verdict.
 *
 * This is S2's traceStep with the attempt resolved first. `classify` is
 * sufficient here only because the wrapped call returns a discriminated value
 * — which is exactly why confluenceTitleFetcher grew an outcome sibling rather
 * than a tracer argument.
 */
export async function traceOutcomeStep(runDir, { phaseId, name, classify } = {}, fn) {
  const attempt = await resolveTraceAttempt(runDir, phaseId)
  return traceStep(runDir, { stage: phaseId, attempt, name, classify }, fn)
}
