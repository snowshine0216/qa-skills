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
// A POST-COMPLETION STAGE IS NOT SWEPT, and the exception is now a BACKSTOP rather
// than the thing keeping the two spawning stages correct.
//
// It was load-bearing while `repro_report` and `suggestion_generation` printed
// `SPAWN_MANIFEST:` themselves and returned state normally: they dispatched and
// CLOSED inside one process, so the close reached the sweep, which would look for
// the output a moment before the subagent had even been dispatched and write
// `failed` on a call about to succeed — a confident wrong answer in place of an
// open one. Both now throw the spawn signal
// (`run-reporting/postCompletionStages.mjs`), so they take the PAUSED branch above
// and never reach the sweep at all. Their calls still stay `dispatched`, which is
// what the run actually observed — nothing resumes a post-completion stage.
//
// It is KEPT because two live paths still need it, and removing it would trade a
// one-line guard for a wrong answer on either. `github_issues` closes normally and
// would be swept; that is harmless only for as long as it records no llm call, and
// it is not this module's business to depend on that. `repro_report` ALSO closes
// normally on the branch where there is nothing to re-verify and no manifest is
// written. Neither is a bug today; both would be the moment the guard went.
//
// It costs no violation either way: these stages bracket no lifecycle events, so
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
