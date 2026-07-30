// skills/qa-browser-test/scripts/lib/run-reporting/postCompletionStages.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the repro_report, suggestion_generation, and
// github_issues post-completion stage drivers — runReproReport,
// runSuggestionGeneration, runGithubIssues.
import { recordManifestDispatch } from '../trace/llmTrace.mjs'
import { resolveStageAttempt } from '../trace/stageAttempt.mjs'

// These two stages hand-roll the spawn handoff — they print `SPAWN_MANIFEST:`
// themselves and return state normally, rather than throwing the spawn signal the
// pipeline's other spawning stages use. So they must hand-roll the llm dispatch
// record too: stageTrace's PAUSED branch is where every other stage's manifest is
// recorded, and these never take it.
//
// stageTrace deliberately does NOT sweep a post-completion stage afterwards. These
// dispatch and close inside one process, so a sweep would look for the output a
// moment before the subagent has been dispatched and write `failed` on a call about
// to succeed. The record stays `dispatched`, which is what this run actually
// observed.
async function traceDispatch(runDir, stage, manifestPath) {
  if (!manifestPath) return
  await recordManifestDispatch(runDir, {
    stage,
    attempt: await resolveStageAttempt(runDir, stage),
    manifestPath,
  })
}

export async function runSuggestionGeneration(state, opts) {
  const runId = state.run.run_id
  const strategyTestRunDir = state.run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runSuggestionGeneration: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const { manifestPath } = await (await import('../run-reporting/suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir, strategyTestRunDir })
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  await traceDispatch(opts.runDir, 'suggestion_generation', manifestPath)
  return state
}

export async function runReproReport(state, opts) {
  const runId = state.run.run_id
  const { manifestPath } = await (await import('../run-reporting/reproReportBuilder.mjs')).runReproReport({ runId, runDir: opts.runDir })
  if (manifestPath) console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  await traceDispatch(opts.runDir, 'repro_report', manifestPath)
  return state
}

export async function runGithubIssues(state, opts) {
  const runId = state.run.run_id
  await (await import('../defect-detection/githubIssuesStage.mjs')).runGithubIssuesStage({
    runId,
    runDir: opts.runDir,
  })
  return state
}
