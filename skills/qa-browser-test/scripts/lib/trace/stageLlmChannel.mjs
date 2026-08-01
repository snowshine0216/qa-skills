// The llm channel as the STAGE BRACKET sees it: what to record when a stage pauses,
// and what to close when one ends.
//
// Split out of stageTrace.mjs, which owns the stage/io/invocation records and was
// carrying this policy as well. Two exits, opposite reasons, and one exception that
// needs stating — that is more than a line of wiring, and stageTrace crossed its
// module-size ratchet holding it.
//
// ON A PAUSE the manifest has just been written, so this is the one moment the
// pipeline holds the stage, its attempt and its manifest path together — every
// spawning stage reports the path through runStageHandler's `{outcome:'paused',
// manifestPath}`. Recording a dispatch anywhere else would mean repeating it at each
// of the dozen sites that write a manifest.
//
// ON A CLOSE OR A FAIL the subagent has already returned, so any dispatch the stage
// left open is now answerable: its output either landed or it did not. Without the
// sweep every call would read `dispatched` forever, and the completeness gate's "llm
// call with no output" would fire on calls that finished fine — because the process
// that dispatched them exited before they could return.
//
// Post-completion stages now re-enter after their output lands. A pause never
// sweeps; a close always does, so a produced report cannot remain labelled as an
// in-flight call.
//
// Never throws — the negative contract in stageTrace.mjs's header covers this module.
import { recordManifestDispatch } from './llmTrace.mjs'
import { closeOpenLlmCalls } from './llmSweep.mjs'

/** Record the dispatch half for a stage that just wrote a manifest. Never throws. */
export async function recordStageDispatch(ctx, manifestPath) {
  if (!ctx || !manifestPath) return
  await recordManifestDispatch(ctx.runDir, { stage: ctx.stage, attempt: ctx.attempt, manifestPath })
}

/** Close whatever this stage left open. Never throws. */
export async function sweepStageLlmCalls(ctx, { stageFailed = false } = {}) {
  if (!ctx) return
  await closeOpenLlmCalls(ctx.runDir, { stage: ctx.stage, stageFailed })
}
