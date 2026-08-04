// The stage half of qa-browser-test's run trace, wrapped around the ONE call
// that invokes a stage handler.
//
// THE CONTRACT IS NEGATIVE, and it is the whole point of this module: nothing
// here may change what a stage computes, what it returns, or how it fails.
// appendTrace never throws, so a dead trace channel costs the run nothing — the
// silence is paid for by run.json's sticky flag rather than by a crash.
//
// A SPAWN IS A PAUSE, NOT AN END. run.sh exits 0 on SPAWN_MANIFEST without
// closing the stage, so a spawning stage legitimately carries an `open` with no
// terminal row in BOTH channels until the resumed process closes it. The trace
// reproduces that exactly: `open`, a `spawn_pause` step naming the manifest, and
// no terminal stage row. Terminating it here would make the trace disagree with
// events.jsonl, and the completeness gate — which takes its expectations from
// events.jsonl, never from the trace — would read every spawn as an unclosed stage.
//
// Outputs are declared on close AND on fail — on a failure, that a declared
// artifact is absent is precisely the signal — and NOT on a pause, where "the
// output is missing" is not yet a fact about the run.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildInvocationRecord, buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { runStageHandler } from '../pipeline/stageHandlerRun.mjs'
import { declaredStageIoForRun } from './stageIoForRun.mjs'
import { recordStageDispatch, sweepStageLlmCalls } from './stageLlmChannel.mjs'
import { appendDeclaredIo } from './stageIoRecords.mjs'
import { stageInvocationParams } from './stageInvocationParams.mjs'
import { resolveStageAttempt } from './stageAttempt.mjs'
import { beginArtifactCapture, captureArtifactOutputs } from '../../../../../lib/run-trace/artifactCapture.mjs'

export const SPAWN_PAUSE_STEP = 'spawn_pause'

const PAUSE_REASON = 'stage paused for a subagent; the resumed process closes it. SPAWN_MANIFEST:'

function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `non-Error thrown: ${String(error)}`
}

const stageRecord = (ctx, lifecycle, error) => buildStageRecord({
  stage: ctx.stage,
  attempt: ctx.attempt,
  timestamp: nowIso(),
  lifecycle,
  error: error ? describeError(error) : null,
})

const pauseRecord = (ctx, manifestPath) => buildStepRecord({
  stage: ctx.stage,
  attempt: ctx.attempt,
  timestamp: nowIso(),
  name: SPAWN_PAUSE_STEP,
  status: 'ok',
  reason: `${PAUSE_REASON} ${manifestPath}`,
})

// A stage's inputs are its ARGUMENTS as much as its reads, and only the reads
// were ever recorded. Emitted between the `open` and the io rows, so the trace
// reads in the order the stage experienced it.
//
// Wrapped, because a params builder that threw would take the stage's `open`
// with it and turn an instrumentation defect into a dead stage — the negative
// contract in this module's header forbids exactly that.
async function appendInvocation(ctx, task) {
  let resolved
  try {
    resolved = stageInvocationParams({ stage: ctx.stage, runDir: ctx.runDir, task, env: process.env })
  } catch (error) {
    resolved = {
      entry: `stageDispatch.mjs ${ctx.stage}`,
      params: { unresolved: `the parameter builder threw, so this stage's arguments were not recorded: ${describeError(error)}` },
    }
  }
  await appendTrace(ctx.runDir, buildInvocationRecord({
    stage: ctx.stage,
    attempt: ctx.attempt,
    timestamp: nowIso(),
    entry: resolved.entry,
    params: resolved.params,
  }))
}

/**
 * Open a stage, record what it was called with, and declare its inputs.
 * Never throws.
 *
 * `task` is optional so the two existing direct callers keep working; without
 * it the invocation row still carries the stage, the run dir and the env flags,
 * which is strictly more than the nothing recorded before.
 *
 * `resolveIo` is a seam, defaulted to the real table and overridden only by the
 * test that proves a THROWING table is recorded rather than swallowed — a case no
 * fixture can produce, since a run dir bad enough to make the real table throw is
 * too bad to write the record proving it was noticed.
 */
export async function openStageTrace(runDir, stage, { resolveIo = declaredStageIoForRun } = {}) {
  const ctx = { runDir, stage, attempt: await resolveStageAttempt(runDir, stage), resolveIo }
  await appendTrace(runDir, stageRecord(ctx, 'open'))
  await beginArtifactCapture(runDir, stage)
  return ctx
}

/** Add state-dependent invocation and input rows after workflow state is loaded. */
export async function describeStageTrace(ctx, task = null) {
  if (!ctx) return
  await appendInvocation(ctx, task)
  await appendDeclaredIo(ctx, 'in', ctx.resolveIo ?? declaredStageIoForRun, task)
}

export async function beginStageTrace(runDir, stage, task = null, { resolveIo = declaredStageIoForRun } = {}) {
  const ctx = await openStageTrace(runDir, stage, { resolveIo })
  await describeStageTrace(ctx, task)
  return ctx
}

/**
 * Close, fail or pause the stage. Never throws, never inspects what it computed.
 *
 * Both exits touch the llm channel, for opposite reasons — a pause records the
 * dispatch it just made, an end closes whatever it left open. stageLlmChannel.mjs
 * owns that policy and states why, including the post-completion exception.
 */
export async function endStageTrace(ctx, { paused = false, manifestPath = null, error = null } = {}) {
  if (!ctx) return
  if (paused) {
    await appendTrace(ctx.runDir, pauseRecord(ctx, manifestPath))
    await recordStageDispatch(ctx, manifestPath)
    return
  }
  await appendTrace(ctx.runDir, error ? stageRecord(ctx, 'fail', error) : stageRecord(ctx, 'close'))
  // The resolver the OPEN used, carried on the ctx: outputs and inputs must come
  // from one table, or a stage could close against a different declaration than
  // it opened with.
  await appendDeclaredIo(ctx, 'out', ctx.resolveIo ?? declaredStageIoForRun)
  await sweepStageLlmCalls(ctx, { stageFailed: Boolean(error) })
  await captureArtifactOutputs(ctx.runDir, { stage: ctx.stage, attempt: ctx.attempt })
}

/**
 * Run one stage handler with the trace brackets around it.
 *
 * The single choke point: `pipeline/stageDispatch.mjs`'s main is its only
 * caller, so there is exactly one place a stage can be dispatched from and
 * exactly one place it can be traced from. Returns whatever runStageHandler
 * returned, and rethrows whatever it threw.
 */
export async function runStageTraced({ handler, state, stageOpts, opts, traceContext = null }) {
  // `state.task` is passed rather than re-read from disk: the dispatcher already
  // holds the loaded state, and a second read here could observe a task.json
  // half-written by the previous stage's save.
  const ctx = traceContext ?? await beginStageTrace(opts.runDir, opts.stage, state?.task ?? null)
  try {
    const result = await runStageHandler(handler, state, stageOpts, opts)
    await endStageTrace(ctx, { paused: result?.outcome === 'paused', manifestPath: result?.manifestPath ?? null })
    return result
  } catch (error) {
    await endStageTrace(ctx, { error })
    throw error
  }
}
