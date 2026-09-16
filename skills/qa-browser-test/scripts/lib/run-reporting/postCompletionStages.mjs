// skills/qa-browser-test/scripts/lib/run-reporting/postCompletionStages.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the repro_report, suggestion_generation, and
// github_issues post-completion stage drivers — runReproReport,
// runSuggestionGeneration, runGithubIssues.
import { saveState } from '../run-context/workflowState.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { hasPostCompletionOutput } from './postCompletionLifecycle.mjs'
import { maybeWriteDerivedRunUsage } from './derivedRunUsage.mjs'
import { resolveStageAttempt } from '../trace/stageAttempt.mjs'

async function rewriteWhenOutputReady(runDir, stage) {
  if (!(await hasPostCompletionOutput(runDir, stage))) return false
  await maybeWriteDerivedRunUsage(runDir)
  return true
}

// Spawning post-completion stages use the same pause/resume contract as tracked
// stages. The first invocation writes a manifest and throws SpawnSignal; a later
// invocation observes the required output and returns normally. The common trace
// bracket then closes the LLM call and the lifecycle bridge closes the phase.

export async function runSuggestionGeneration(state, opts) {
  const runId = state.run.run_id
  const strategyTestRunDir = state.run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runSuggestionGeneration: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  if (await rewriteWhenOutputReady(opts.runDir, 'suggestion_generation')) return state
  const { manifestPath } = await (await import('../run-reporting/suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir, strategyTestRunDir })
  const attempt = await resolveStageAttempt(opts.runDir, 'suggestion_generation')
  await appendSpawnEvent(opts.runDir, {
    stage: 'suggestion_generation', attempt, subagent: 'improvement-suggester',
    manifest_path: manifestPath, timestamp: nowIso(),
  })
  await saveState(state)
  throw spawnSignal(manifestPath)
}

export async function runReproReport(state, opts) {
  const runId = state.run.run_id
  if (await rewriteWhenOutputReady(opts.runDir, 'repro_report')) return state
  const { manifestPath } = await (await import('../run-reporting/reproReportBuilder.mjs')).runReproReport({ runId, runDir: opts.runDir })
  // NO manifest is a legitimate outcome, not a missing one: reproReportBuilder
  // writes nothing when the run has no failed or blocked scenario to re-verify.
  // That case closes normally — throwing a signal with a null path would put
  // `SPAWN_MANIFEST: null` on stdout for the orchestrator to dispatch.
  if (!manifestPath) return state
  const attempt = await resolveStageAttempt(opts.runDir, 'repro_report')
  await appendSpawnEvent(opts.runDir, {
    stage: 'repro_report', attempt, subagent: 'qa-repro-reporter',
    manifest_path: manifestPath, timestamp: nowIso(),
  })
  await saveState(state)
  throw spawnSignal(manifestPath)
}

export async function runGithubIssues(state, opts) {
  if (await rewriteWhenOutputReady(opts.runDir, 'github_issues')) return state
  const runId = state.run.run_id
  await (await import('../defect-detection/githubIssuesStage.mjs')).runGithubIssuesStage({
    runId,
    runDir: opts.runDir,
  })
  await maybeWriteDerivedRunUsage(opts.runDir)
  return state
}
