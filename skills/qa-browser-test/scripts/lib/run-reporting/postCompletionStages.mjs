// skills/qa-browser-test/scripts/lib/run-reporting/postCompletionStages.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the repro_report, suggestion_generation, and
// github_issues post-completion stage drivers — runReproReport,
// runSuggestionGeneration, runGithubIssues.
import { saveState } from '../run-context/workflowState.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'

// THESE TWO THROW THE SPAWN SIGNAL, like every other spawning stage. They used to
// print `SPAWN_MANIFEST:` themselves and return state normally, which meant they
// also had to hand-roll their own llm dispatch record — stageTrace's PAUSED branch
// is where every other stage's manifest is recorded, and these never took it. One
// choke point now owns both: runStageHandler prints the marker,
// stageLlmChannel.recordStageDispatch writes the dispatch.
//
// `saveState` BEFORE the throw, which is what makes this a no-op rather than a
// control-flow change with a state change hidden in it. runStageHandler skips its
// own save on a SpawnSignal, on the stated contract that "the handler has already
// persisted whatever it needed before throwing" — so the save moves here, exactly
// as finalReportDispatch.dispatchFinalReportSpawn does it. MEASURED on a temp copy
// of a real run first: the save these stages were getting wrote back a task.json
// identical apart from `updated_at` and a byte-identical run.json, and the one
// substantive change on the entry path (reconcileFromDisk) persists itself before
// loadState re-reads it. Preserved anyway rather than argued away, because
// `liftSkippedToPending` is applied in memory after that and is not.
//
// A PAUSE THEY NEVER RESUME FROM IS FINE, and it is the thing to check when
// reading this. Nothing re-enters a post-completion stage — they are not in
// STAGE_ORDER and have no `task.stages` entry at all — so the trace now carries a
// `pause` where it carried a `close`. That does not reach the stage rollup, which
// takes its attempts from the COST channel (events.jsonl), and these stages bracket
// no lifecycle events: the row reads `ran:false, outcome:not_run` either way.
// Verified end to end against the real BCIN-8194 run directory.

export async function runSuggestionGeneration(state, opts) {
  const runId = state.run.run_id
  const strategyTestRunDir = state.run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runSuggestionGeneration: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const { manifestPath } = await (await import('../run-reporting/suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir, strategyTestRunDir })
  await saveState(state)
  throw spawnSignal(manifestPath)
}

export async function runReproReport(state, opts) {
  const runId = state.run.run_id
  const { manifestPath } = await (await import('../run-reporting/reproReportBuilder.mjs')).runReproReport({ runId, runDir: opts.runDir })
  // NO manifest is a legitimate outcome, not a missing one: reproReportBuilder
  // writes nothing when the run has no failed or blocked scenario to re-verify.
  // That case closes normally — throwing a signal with a null path would put
  // `SPAWN_MANIFEST: null` on stdout for the orchestrator to dispatch.
  if (!manifestPath) return state
  await saveState(state)
  throw spawnSignal(manifestPath)
}

export async function runGithubIssues(state, opts) {
  const runId = state.run.run_id
  await (await import('../defect-detection/githubIssuesStage.mjs')).runGithubIssuesStage({
    runId,
    runDir: opts.runDir,
  })
  return state
}
