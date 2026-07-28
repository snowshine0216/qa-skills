// skills/qa-browser-test/scripts/lib/pipeline/stageDispatch.mjs
// The stage-handler table and the CLI entrypoint driver. Originally relocated
// verbatim from runStage.mjs by Slice 8 of its decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/), which moved `main`
// WHOLESALE because that slice's rule was byte-identical movement. `main` has
// since been decomposed on its own terms across seven collaborators, each a
// named step of the entry flow: profileRegistryVerbs, directVerbs,
// stageStateSeed, stageEntryReconcile, stageResumeGuards, stageOptsBuilder,
// stageHandlerRun. What is left here is the wiring and the order.

import { loadState } from '../run-context/workflowState.mjs'
import { runProfileCollection } from '../environment/profileCollectionStage.mjs'
import { parseArgs } from './cliArgs.mjs'
import { shouldRetrySkipped, liftSkippedToPending } from './resumePolicy.mjs'
import { runInit } from './initStage.mjs'
import { runDependencyClassification } from '../object-provisioning/dependencyClassificationStage.mjs'
import { runObjectCreation } from '../object-provisioning/objectCreationStage.mjs'
import { runTestPlan } from '../test-plan/testPlanStage.mjs'
import { runExecution } from './executionStage.mjs'
import { runKnowledgeSave } from './knowledgeSaveStage.mjs'
import { runFinalReport } from '../run-reporting/finalReportStage.mjs'
import { runReproReport, runSuggestionGeneration, runGithubIssues } from '../run-reporting/postCompletionStages.mjs'
import { runReview } from '../review/reviewStage.mjs'
import { runUserPlanApprovalStage } from './userPlanApprovalStage.mjs'
import { runProfileRegistryVerb } from './profileRegistryVerbs.mjs'
import { dispatchDirectVerb } from './directVerbs.mjs'
import { parseEnvsJson, initialRunFlags, loadStateSeed } from './stageStateSeed.mjs'
import { reconcileBeforeStage } from './stageEntryReconcile.mjs'
import { isUnresumableRun, isCompletedShortCircuit, UNRESUMABLE_RUN_MESSAGE } from './stageResumeGuards.mjs'
import { buildStageOpts } from './stageOptsBuilder.mjs'
import { runStageTraced } from '../trace/stageTrace.mjs'

export const STAGE_HANDLERS = {
  init: runInit,
  dependency_classification: runDependencyClassification,
  profile_collection: runProfileCollection,
  test_plan: runTestPlan,
  review: runReview,
  user_plan_approval: runUserPlanApprovalStage,
  object_creation: runObjectCreation,
  execution: runExecution,
  knowledge_save: runKnowledgeSave,
  final_report: runFinalReport,
  repro_report: runReproReport,
  suggestion_generation: runSuggestionGeneration,
  github_issues: runGithubIssues,
}

/**
 * Pure. The handler serving `stage`, or null.
 *
 * The Object.hasOwn guard is load-bearing, not defensive style. STAGE_HANDLERS is
 * an object literal and inherits Object.prototype, so a bare `STAGE_HANDLERS[stage]`
 * answers `constructor`, `toString`, `valueOf` and `hasOwnProperty` with an
 * inherited function. Every one of those is truthy, so the "Unknown stage" exit was
 * skipped and the inherited function was invoked AS a stage handler —
 * `Object(state, stageOpts)` returns `state`, which was then saved. The run exited 0
 * having silently done nothing, which is the one outcome a dispatcher must never
 * produce for a name it does not know.
 */
export function stageHandlerFor(stage) {
  return Object.hasOwn(STAGE_HANDLERS, stage) ? STAGE_HANDLERS[stage] : null
}

export async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (await runProfileRegistryVerb(opts)) return

  if (!opts.stage || !opts.runDir) {
    console.error('Usage: runStage.mjs <stage|write-meta|write-object-meta|update-meta> <runDir> [options]')
    process.exit(1)
  }

  if (await dispatchDirectVerb(opts)) return

  // Resolved before the first disk read: an unknown stage must cost nothing, and
  // must not create or reconcile a run directory on its way to failing.
  const handler = stageHandlerFor(opts.stage)
  if (!handler) {
    console.error(`Unknown stage: ${opts.stage}`)
    process.exit(1)
  }

  // envs come in from run.sh via QA_BROWSER_ENVS_JSON. When absent or malformed we
  // pass envs=null and loadState preserves whatever was already persisted on disk.
  const { envs, warning } = parseEnvsJson(process.env.QA_BROWSER_ENVS_JSON)
  if (warning) console.warn(warning)

  const loaded = await loadState(opts.runDir, loadStateSeed(opts, process.env, envs, initialRunFlags(opts, process.env)))
  const reconciled = await reconcileBeforeStage(opts, loaded, envs)

  // --reconcile-progress / QA_BROWSER_RETRY_SKIPPED: lift any stage previously
  // marked 'skipped' back to 'pending' so it re-runs under the current orchestrator
  // policy. No-op when neither env var is set.
  const state = shouldRetrySkipped()
    ? { ...reconciled, task: liftSkippedToPending(reconciled.task) }
    : reconciled

  if (isUnresumableRun(state, opts.stage)) {
    console.error(UNRESUMABLE_RUN_MESSAGE)
    process.exit(2)
  }
  if (isCompletedShortCircuit(state.task, opts.stage)) {
    console.log(`Run ${state.task.run_id} is already completed.`)
    return
  }

  // The single choke point (B1): every stage the pipeline dispatches is
  // dispatched HERE, so instrumenting this one call instruments all of them —
  // and no stage can acquire a second, untraced entry path without also
  // acquiring a second dispatcher.
  await runStageTraced({ handler, state, stageOpts: buildStageOpts(opts), opts })
}
