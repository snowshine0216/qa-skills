// The one way a swallowed failure becomes visible.
//
// B3 converts three shapes that were all the same bug: `catch {}`,
// `catch { return null }`, and a catch whose whole body is a console call. Every
// one of them is a decision the pipeline made — degrade, skip, carry on — that
// nothing recorded, so the run's own report could not say it had happened.
//
// WHAT THIS IS NOT ALLOWED TO CHANGE. These sites are non-fatal ON PURPOSE: a
// best-effort browser close must not fail a finished run, and an un-executed
// run's missing `scenarios/` is not an error. So every converted site keeps its
// original return value and its original (non-)throw exactly, and this helper
// never throws — appendTrace already guarantees that, and the sticky flag in
// run.json pays for the resulting silence if the trace channel itself is dead.
//
// THE STAGE IS RESOLVED, NOT GUESSED. schema.mjs requires a non-empty stage on
// every record, and these are cross-cutting utilities with no stage of their
// own. The stage that is currently open in events.jsonl is the honest answer;
// when none is, RUN_BOUNDARY_STAGE says so rather than blaming whichever stage
// happened to close last.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace, appendTraceSync } from '../../../../../lib/run-trace/writer.mjs'
import { buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import {
  resolveOpenStage, resolveOpenStageSync, resolveStageAttempt, resolveStageAttemptSync,
} from './stageAttempt.mjs'
import { reasonFor } from './reasonCodes.mjs'

/**
 * The stage a run-scoped failure is filed under when no stage is open.
 *
 * Deliberately NOT a member of TRACE_PIPELINE: it is not a stage the pipeline
 * can run, so it must never appear as a reserved row or be counted as one that
 * failed to execute. It exists so `where did this happen` has an answer that is
 * true — between stages — instead of one that is merely well-formed.
 */
export const RUN_BOUNDARY_STAGE = 'run_boundary'

export function describeCause(error) {
  if (error instanceof Error) return `${error.code ? `${error.code} ` : ''}${error.message}`
  return String(error)
}

/**
 * I/O: record one swallowed failure. Never throws.
 *
 * `step` is the OPERATION that failed (`close_shared_session`), `code` is the
 * kind of failure from the closed enum (`session_close_failed`). errorAnalysis
 * groups on both, so a run with four different failing operations sharing one
 * code still renders as four rows.
 */
export async function traceSilentFailure(runDir, { stage = null, step, code, detail }) {
  const resolved = stage || (await resolveOpenStage(runDir)) || RUN_BOUNDARY_STAGE
  await appendTrace(runDir, failedStep(resolved, await resolveStageAttempt(runDir, resolved), { step, code, detail }))
}

/**
 * Synchronous twin. A synchronous call STAYS synchronous — several converted
 * sites are best-effort cleanups whose callers do not await them, and turning
 * one into a promise would leave a floating write that a process exiting
 * immediately afterwards never settles.
 */
export function traceSilentFailureSync(runDir, { stage = null, step, code, detail }) {
  const resolved = stage || resolveOpenStageSync(runDir) || RUN_BOUNDARY_STAGE
  appendTraceSync(runDir, failedStep(resolved, resolveStageAttemptSync(runDir, resolved), { step, code, detail }))
}

const failedStep = (stage, attempt, { step, code, detail }) => buildStepRecord({
  stage,
  attempt,
  timestamp: nowIso(),
  name: step,
  status: 'failed',
  reason: reasonFor(code, detail),
})
