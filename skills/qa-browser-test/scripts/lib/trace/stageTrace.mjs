// The stage half of qa-browser-test's run trace, wrapped around the ONE call
// that invokes a stage handler.
//
// THE CONTRACT IS NEGATIVE, and it is the whole point of this module: nothing
// here may change what a stage computes, what it returns, or how it fails.
// appendTrace never throws, so a dead trace channel costs the run nothing —
// and the resulting silence is paid for by run.json's sticky flag rather than
// by a crash.
//
// A SPAWN IS A PAUSE, NOT AN END. run.sh exits 0 on SPAWN_MANIFEST without
// closing the stage, so a spawning stage legitimately carries an `open` with no
// terminal row in BOTH channels until the resumed process closes it. The trace
// reproduces that shape exactly: `open`, a `spawn_pause` step naming the
// manifest, and no terminal stage row. Terminating it here would make the trace
// disagree with events.jsonl, and the completeness gate — which takes its
// expectations from events.jsonl and never from the trace — would read every
// normal spawn as an unclosed stage.
//
// Outputs are declared on close AND on fail — on a failure, that a declared
// artifact is absent is precisely the signal — and NOT on a pause, where "the
// output is missing" is not yet a fact about the run.
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { buildInvocationRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { runStageHandler } from '../pipeline/stageHandlerRun.mjs'
import { declaredStageIo } from './stageDeclaredIo.mjs'
import { stageInvocationParams } from './stageInvocationParams.mjs'
import { resolveStageAttempt } from './stageAttempt.mjs'

export const SPAWN_PAUSE_STEP = 'spawn_pause'

const PAUSE_REASON = 'stage paused for a subagent; the resumed process closes it. SPAWN_MANIFEST:'

function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `non-Error thrown: ${String(error)}`
}

// bytes/sha are only meaningful for a file that is really there. `present: false`
// with null bytes is a declared artifact that did not land; `bytes: 0` would
// claim a real empty file, which is a different and much quieter failure.
function inspect(path) {
  try {
    return {
      present: true,
      bytes: statSync(path).size,
      sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    }
  } catch {
    return { present: false, bytes: null, sha256: null }
  }
}

async function appendDeclaredIo(ctx, direction) {
  for (const entry of declaredStageIo(ctx.stage, ctx.runDir)) {
    if (entry.direction !== direction) continue
    const { present, bytes, sha256 } = inspect(entry.path)
    await appendTrace(ctx.runDir, buildIoRecord({
      stage: ctx.stage,
      attempt: ctx.attempt,
      timestamp: nowIso(),
      direction,
      path: entry.path,
      declared: true,
      present,
      bytes,
      sha256,
    }))
  }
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
 */
export async function beginStageTrace(runDir, stage, task = null) {
  const ctx = { runDir, stage, attempt: await resolveStageAttempt(runDir, stage) }
  await appendTrace(runDir, stageRecord(ctx, 'open'))
  await appendInvocation(ctx, task)
  await appendDeclaredIo(ctx, 'in')
  return ctx
}

/** Close, fail or pause the stage. Never throws, never inspects what it computed. */
export async function endStageTrace(ctx, { paused = false, manifestPath = null, error = null } = {}) {
  if (!ctx) return
  if (paused) {
    await appendTrace(ctx.runDir, pauseRecord(ctx, manifestPath))
    return
  }
  await appendTrace(ctx.runDir, error ? stageRecord(ctx, 'fail', error) : stageRecord(ctx, 'close'))
  await appendDeclaredIo(ctx, 'out')
}

/**
 * Run one stage handler with the trace brackets around it.
 *
 * The single choke point: `pipeline/stageDispatch.mjs`'s main is its only
 * caller, so there is exactly one place a stage can be dispatched from and
 * exactly one place it can be traced from. Returns whatever runStageHandler
 * returned, and rethrows whatever it threw.
 */
export async function runStageTraced({ handler, state, stageOpts, opts }) {
  // `state.task` is passed rather than re-read from disk: the dispatcher already
  // holds the loaded state, and a second read here could observe a task.json
  // half-written by the previous stage's save.
  const ctx = await beginStageTrace(opts.runDir, opts.stage, state?.task ?? null)
  try {
    const result = await runStageHandler(handler, state, stageOpts, opts)
    await endStageTrace(ctx, { paused: result?.outcome === 'paused', manifestPath: result?.manifestPath ?? null })
    return result
  } catch (error) {
    await endStageTrace(ctx, { error })
    throw error
  }
}
