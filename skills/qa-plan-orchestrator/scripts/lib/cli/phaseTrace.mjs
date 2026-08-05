// The stage half of the run trace, emitted NODE-SIDE.
//
// run.sh already drives a stage lifecycle in bash (node costTrackerHook
// open|fail|close, writing cost_events.jsonl) with the round in hand, so the
// obvious question is why this lives in node at all. Two reasons, and the second
// only became true with resolveTraceAttempt: the io declaration needs
// per-branch knowledge bash does not have, and node can now derive the SAME
// attempt bash used instead of inventing one.
//
// That makes one asymmetry mandatory. On SPAWN_MANIFEST, run.sh exits 0 WITHOUT
// calling the close hook, so a spawning stage legitimately carries an `open`
// with no `close` in cost_events until the resumed process closes it. The trace
// reproduces that shape exactly — otherwise the S6 completeness gate, whose
// expectations come from PHASE_ORDER x cost_events.jsonl and NEVER from the
// trace, reads every normal spawn as a missing close.
//
// A spawn is therefore a stage PAUSE: `open`, a `step` record naming the
// manifest, and no terminal stage row. The step is what lets a reader tell
// "paused for a subagent" apart from "crashed leaving the stage open" without
// widening the closed four-verb stage lifecycle or touching cost_events, which
// must stay byte-stable as the gate's independent oracle.
// Every record is built through lib/run-trace/events.mjs; invalid hand-rolled
// records are refused by the writer and count as trace loss.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendTrace, appendTraceSync } from '../../../../../lib/run-trace/writer.mjs'
import { buildInvocationRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'
import { closeOpenLlmCalls } from '../trace/llmSweep.mjs'
import { declaredPhaseIo } from './phaseDeclaredIo.mjs'
import { phaseInvocationParams } from './phaseInvocationParams.mjs'
import { resolveReadablePhasePrerequisiteFiles } from '../promptDrafting/phasePaths.mjs'
import { inspectTracePath } from './materializedInputTrace.mjs'
import { refreshArtifactLookupLifecycle } from '../artifact/artifactLookupLifecycle.mjs'
import { beginArtifactCapture, captureArtifactOutputs } from '../../../../../lib/run-trace/artifactCapture.mjs'
import { reconcileProducerArtifacts } from './producerArtifactReconciliation.mjs'
export { traceMaterializedInput } from './materializedInputTrace.mjs'

export const SPAWN_PAUSE_STEP = 'spawn_pause'
const PAUSE_REASON = 'stage paused for a subagent; the resumed process closes it. SPAWN_MANIFEST:'

function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return `non-Error thrown: ${String(error)}`
}

function readTask(runDir) {
  try {
    return JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
  } catch {
    return {}
  }
}

function stageRecord(ctx, lifecycle, error) {
  return buildStageRecord({
    stage: ctx.stage,
    attempt: ctx.attempt,
    timestamp: nowIso(),
    lifecycle,
    error: error ? describeError(error) : null,
  })
}

function pauseRecord(ctx, manifestPath) {
  return buildStepRecord({
    stage: ctx.stage,
    attempt: ctx.attempt,
    timestamp: nowIso(),
    name: SPAWN_PAUSE_STEP,
    status: 'ok',
    reason: `${PAUSE_REASON} ${manifestPath}`,
  })
}

// `entry.declared` is carried through rather than hardcoded true. A required
// input and an optional read are different claims, and flattening the second
// into the first reports the normal shape of a run without figma evidence as a
// missing input. An entry with no explicit flag stays required, so an older
// table row keeps the behaviour it had.
async function appendDeclaredIo(ctx, direction) {
  const task = direction === 'out' ? readTask(ctx.runDir) : ctx.task
  const diskRound = Number(task?.[`${ctx.stage}_disk_round`] || 0)
  const round = direction === 'out' && diskRound > 0 ? diskRound : ctx.attempt
  let resolvedPrerequisites
  if (direction === 'in') {
    try {
      resolvedPrerequisites = await resolveReadablePhasePrerequisiteFiles(ctx.stage, ctx.featureId, ctx.runDir, task)
    } catch { resolvedPrerequisites = undefined }
  }
  const declared = declaredPhaseIo(ctx.stage, ctx.featureId, ctx.runDir, task, { round, resolvedPrerequisites })
  for (const entry of declared) {
    if (entry.direction !== direction) continue
    const { present, bytes, sha256 } = inspectTracePath(entry.path)
    await appendTrace(ctx.runDir, buildIoRecord({
      stage: ctx.stage,
      attempt: ctx.attempt,
      timestamp: nowIso(),
      direction,
      path: entry.path,
      declared: entry.declared !== false,
      present,
      bytes,
      sha256,
    }))
  }
}

// A phase's inputs are its ARGUMENTS as much as its reads, and only the reads
// were ever recorded. Emitted between the `open` and the io rows so the trace
// reads in the order the phase experienced: it opened, it was called with this,
// it then touched these files.
//
// Wrapped, because a params builder that threw would take the stage's `open`
// with it and turn an instrumentation defect into a dead phase — the one thing
// this module's negative contract forbids. A throw degrades to an invocation
// row that says it could not resolve, which is still more than the blank the
// dashboard showed before.
async function appendInvocation(ctx) {
  let resolved
  try {
    resolved = phaseInvocationParams({
      phaseId: ctx.stage,
      featureId: ctx.featureId,
      runDir: ctx.runDir,
      task: ctx.task,
      env: process.env,
      round: ctx.attempt,
    })
  } catch (error) {
    resolved = {
      entry: `runPhase.mjs ${ctx.stage}`,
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

/** Open a stage, record what it was called with, and declare its inputs. Never throws. */
export async function beginPhaseTrace(phaseId, featureId, runDir) {
  const ctx = {
    runDir,
    stage: phaseId,
    featureId,
    attempt: await resolveTraceAttempt(runDir, phaseId),
    task: readTask(runDir),
  }
  await appendTrace(runDir, stageRecord(ctx, 'open'))
  await appendInvocation(ctx)
  await appendDeclaredIo(ctx, 'in')
  await beginArtifactCapture(runDir, phaseId)
  return ctx
}

/**
 * Close the stage, fail it, or leave it paused. Never throws, and never
 * inspects or alters what the phase computed.
 *
 * Outputs are declared on close AND on fail — on a failure, that a declared
 * artifact is absent is precisely the signal. They are NOT declared on a pause:
 * the stage has not ended, so "the output is missing" is not yet a fact about
 * the run, it is just where the pipeline stopped.
 *
 * S5's llm sweep runs on the same two terminal branches, and for the same
 * reason: an LLM call this stage dispatched is only knowably finished once the
 * stage is. Not on a pause — the subagent has not run yet.
 */
export async function endPhaseTrace(ctx, error) {
  if (!ctx) return
  if (error instanceof OrchestratorSpawnSignal) {
    // Synchronous: runPhase.mjs exits immediately after catching this, and
    // process.exit does not flush a pending async fs write.
    appendTraceSync(ctx.runDir, pauseRecord(ctx, error.manifestPath))
    return
  }
  await appendTrace(ctx.runDir, error ? stageRecord(ctx, 'fail', error) : stageRecord(ctx, 'close'))
  await appendDeclaredIo(ctx, 'out')
  if (!error) await refreshArtifactLookupLifecycle(ctx)
  await closeOpenLlmCalls(ctx.runDir, { phaseId: ctx.stage, attempt: ctx.attempt, stageFailed: Boolean(error) })
  await captureArtifactOutputs(ctx.runDir, { stage: ctx.stage, attempt: ctx.attempt })
  await reconcileProducerArtifacts(ctx.runDir, { phaseId: ctx.stage, attempt: ctx.attempt })
}

/**
 * The second exit site. handleWikiInjectionResult writes SPAWN_MANIFEST and
 * calls process.exit(0) ITSELF, from inside the dispatch, so the wrapper's catch
 * never sees it — and again, the write has to land before the exit.
 */
export async function tracePhaseSpawnPause(runDir, phaseId, manifestPath) {
  const ctx = { runDir, stage: phaseId, attempt: await resolveTraceAttempt(runDir, phaseId) }
  appendTraceSync(runDir, pauseRecord(ctx, manifestPath))
}
