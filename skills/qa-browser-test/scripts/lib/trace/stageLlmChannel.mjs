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
// A POST-COMPLETION STAGE IS NOT SWEPT, and that exception is load-bearing.
// `repro_report`, `suggestion_generation` and `github_issues` print
// `SPAWN_MANIFEST:` themselves and return state normally
// (`run-reporting/postCompletionStages.mjs`), so they dispatch and close inside ONE
// process: there is no pause, and nothing ever resumes them. Sweeping there would
// look for the output a moment before the subagent had even been dispatched and
// write `failed` on a call about to succeed — a confident wrong answer in place of
// an open one. Their calls stay `dispatched`, which is what the run actually
// observed, and it costs no violation: those stages bracket no lifecycle events, so
// the gate has no ended attempt to scope an `llm_call_without_output` to.
//
// Never throws — the negative contract in stageTrace.mjs's header covers this module.
import { recordManifestDispatch } from './llmTrace.mjs'
import { closeOpenLlmCalls } from './llmSweep.mjs'
import { POST_COMPLETION_STAGES } from '../run-context/stagePipeline.mjs'

/** Record the dispatch half for a stage that just wrote a manifest. Never throws. */
export async function recordStageDispatch(ctx, manifestPath) {
  if (!ctx || !manifestPath) return
  await recordManifestDispatch(ctx.runDir, { stage: ctx.stage, attempt: ctx.attempt, manifestPath })
}

/** Close whatever this stage left open, unless it is post-completion. Never throws. */
export async function sweepStageLlmCalls(ctx, { stageFailed = false } = {}) {
  if (!ctx || POST_COMPLETION_STAGES.includes(ctx.stage)) return
  await closeOpenLlmCalls(ctx.runDir, { stage: ctx.stage, stageFailed })
}
