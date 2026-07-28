// skills/qa-browser-test/scripts/lib/run-reporting/postCompletionStages.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the repro_report, suggestion_generation, and
// github_issues post-completion stage drivers — runReproReport,
// runSuggestionGeneration, runGithubIssues.

export async function runSuggestionGeneration(state, opts) {
  const runId = state.run.run_id
  const strategyTestRunDir = state.run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runSuggestionGeneration: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const { manifestPath } = await (await import('../run-reporting/suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir, strategyTestRunDir })
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  return state
}

export async function runReproReport(state, opts) {
  const runId = state.run.run_id
  const { manifestPath } = await (await import('../run-reporting/reproReportBuilder.mjs')).runReproReport({ runId, runDir: opts.runDir })
  if (manifestPath) console.log(`SPAWN_MANIFEST: ${manifestPath}`)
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
