// skills/qa-browser-test/scripts/lib/pipeline/stageDispatch.mjs
// Slice 8 (Task 13) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the stage-handler table and the CLI entrypoint driver —
// STAGE_HANDLERS and main. main moved WHOLESALE (not split) per this slice's
// dispatch: splitting its verb-dispatch chain out of the function body would
// not be byte-identical movement on the project's last slice.

import { join } from 'node:path'
import { homedir } from 'node:os'
import { loadState, saveState, isRunCompleted } from '../run-context/workflowState.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { loadRegistry, deleteProfile, saveRegistry } from '../environment/profileRegistry.mjs'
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

const STAGE_HANDLERS = {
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

export async function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (opts.profilesListMode) {
    const reg = await loadRegistry(opts.profileRegistry || opts.profiles?.registryPath || join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json'))
    process.stdout.write(JSON.stringify(reg, null, 2) + '\n')
    return
  }
  if (opts.profilesDeleteMode) {
    const path = opts.profileRegistry || opts.profiles?.registryPath || join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')
    const reg = await loadRegistry(path)
    const next = deleteProfile(reg, opts.profilesDeleteMode)
    await saveRegistry(path, next)
    process.stdout.write(`Deleted profile: ${opts.profilesDeleteMode}\n`)
    return
  }

  if (!opts.stage || !opts.runDir) {
    console.error('Usage: runStage.mjs <stage|write-meta|write-object-meta|update-meta> <runDir> [options]')
    process.exit(1)
  }

  const { handleUpdateMeta, handleReconcile, handleMarkDispatched, handleCommitUnit, handleWriteStandaloneUsage } = await import('../unit-commit/runStageSubCommands.mjs')

  if (opts.stage === 'update-meta') { await handleUpdateMeta(opts); return }
  if (opts.stage === 'reconcile') { await handleReconcile(opts); return }
  if (opts.stage === 'mark-object-dispatched' || opts.stage === 'mark-scenario-dispatched') { await handleMarkDispatched(opts); return }
  if (opts.stage === 'write-object-meta' || opts.stage === 'write-meta') { await handleCommitUnit(opts); return }
  if (opts.stage === 'write-standalone-usage') { await handleWriteStandaloneUsage(opts); return }
  if (opts.stage === 'ensure-lanes-authed') {
    // Standalone lane-auth diagnostic verb (Checklist 3 Task 5, A6) — bypasses the
    // task.json/run.json state machine entirely (like reconcile/write-meta above), since
    // it only needs a runDir to write lane_auth.json into. Task 7's dispatch also
    // auto-invokes this before Stage-6 fan-out.
    const { runEnsureLanesAuthedCli } = await import('../browser-session/ensureLanesAuthed.mjs')
    await runEnsureLanesAuthedCli(opts)
    return
  }
  if (opts.stage === 'prep-batch') {
    // Deterministic batch-preparation verb (Task 6, checklist 3, A5/A8) — bypasses the
    // task.json/run.json stage-handler dance entirely (like reconcile/ensure-lanes-authed
    // above): prepBatch.mjs does its own read-only-except-prepared_batch.json I/O and never
    // spends an attempt or appends an event, so routing it through the normal
    // handler+saveState flow (which unconditionally rewrites task.json/run.json) would be
    // both unnecessary and semantically wrong for a "prepare, don't dispatch" verb.
    const { runPrepBatchCli } = await import('../batch/prepBatch.mjs')
    await runPrepBatchCli(opts)
    return
  }
  if (opts.stage === 'dispatch-batch') {
    // The attempt-spending boundary verb (Task 7, checklist 3, A5/A6) — bypasses the
    // task.json/run.json stage-handler dance entirely (like prep-batch/ensure-lanes-authed
    // above): dispatchBatch.mjs does its own revalidate-then-book I/O and is the ONLY place
    // a prepared batch turns into real scenario_start/spawn events.
    const { runDispatchBatchCli } = await import('../batch/dispatchBatch.mjs')
    await runDispatchBatchCli(opts)
    return
  }
  if (opts.stage === 'commit-batch') {
    // The best-effort typed-commit verb (Task 8, checklist 3, A7) — bypasses the
    // task.json/run.json stage-handler dance entirely (like prep-batch/dispatch-batch
    // above): commitBatch.mjs does its own per-unit commit I/O, independently, and is the
    // THIRD (final) step in the prep-batch -> dispatch-batch -> commit-batch lifecycle.
    const { runCommitBatchCli } = await import('../batch/commitBatch.mjs')
    await runCommitBatchCli(opts)
    return
  }
  if (opts.stage === 'waive-gate' || opts.stage === 'reingest-unit') {
    // Operator verbs for coverage-contract v3 (BCIN-8194 Phases 2a/1b) — they touch exactly
    // one artifact each (coverage_v3_gate_waiver.json / coverage_v3_unit_journal.json) and
    // never spend an attempt or reopen a stage, so like reconcile/prep-batch above they
    // bypass the task.json/run.json stage-handler flow entirely.
    const { runWaiveGateCli, runReingestUnitCli } = await import('../coverage-contract/v3AdminCli.mjs')
    await (opts.stage === 'waive-gate' ? runWaiveGateCli(opts) : runReingestUnitCli(opts))
    return
  }
  if (opts.stage === 'reset-dependency-classification') {
    // Operator verb for BCIN-8194 Phase 5 (stale fixture reconcile recovery) — unlike waive-gate
    // and reingest-unit above, this verb DOES touch task.json/run.json: it resets the
    // dependency_classification stage to pending via the standard state helpers. This allows
    // a fresh Stage 2 run when objects_to_create has gone stale relative to the current plan.
    const { runResetDependencyClassificationCli } = await import('../coverage-contract/v3AdminCli.mjs')
    await runResetDependencyClassificationCli(opts)
    return
  }

  const handler = STAGE_HANDLERS[opts.stage]
  if (!handler) {
    console.error(`Unknown stage: ${opts.stage}`)
    process.exit(1)
  }

  // envs come in from run.sh via QA_BROWSER_ENVS_JSON. If the var is absent or
  // malformed we pass envs=null; workflowState.loadState will preserve any envs that
  // were already persisted on disk (resume case).
  let envsFromEnv = null
  if (process.env.QA_BROWSER_ENVS_JSON) {
    try {
      envsFromEnv = JSON.parse(process.env.QA_BROWSER_ENVS_JSON)
    } catch (err) {
      console.warn(`[envs] Failed to parse QA_BROWSER_ENVS_JSON: ${err.message}`)
    }
  }

  let state = await loadState(opts.runDir, {
    runId: process.env.RUN_ID || 'unknown',
    qaPlanPath: opts.qaPlan || process.env.QA_PLAN || '',
    envs: envsFromEnv,
    flags: {
      headless: process.env.QA_BROWSER_HEADLESS !== 'false',
      skip_confirm: process.env.QA_BROWSER_SKIP_CONFIRM === 'true',
      ...(opts.objectsToCreate ? { objects_to_create_seed: opts.objectsToCreate } : {}),
    },
  })

  // Disk is the source of truth (per-unit rework invariant 2). Reconcile
  // before any stage handler reads task.json so handlers never see stale state.
  // Skip for init (run dir does not yet exist) and reconcile (already runs it).
  if (opts.stage !== 'init' && opts.stage !== 'reconcile') {
    try {
      const { reconcileFromDisk } = await import('../unit-commit/reconciler.mjs')
      await reconcileFromDisk(opts.runDir)
      state = await loadState(opts.runDir, {
        runId: process.env.RUN_ID || 'unknown',
        qaPlanPath: opts.qaPlan || process.env.QA_PLAN || '',
        envs: envsFromEnv,
        flags: state.task.flags,
      })
    } catch (err) {
      if (/^LEGACY_LAYOUT/.test(err.message)) {
        console.error(err.message)
        process.exit(2)
      }
      throw err
    }
  }

  // --reconcile-progress / QA_BROWSER_RETRY_SKIPPED: lift any stage previously
  // marked 'skipped' back to 'pending' so it re-runs under the current orchestrator
  // policy. No-op when neither env var is set.
  if (shouldRetrySkipped()) {
    state = { ...state, task: liftSkippedToPending(state.task) }
  }

  // Resume guard: runs created before the strategy-test delegation refactor have
  // strategy_test_run_dir=null. Resuming them is not supported — the stage handlers
  // require a valid strategy_test_run_dir set by the init stage.
  if (opts.stage !== 'init' && opts.stage !== 'write-meta' && (state.run.strategy_test_run_dir == null || state.run.strategy_test_run_dir === '')) {
    console.error(
      `runStage: this run was created before the strategy-test delegation refactor (run.json.strategy_test_run_dir is null).\n` +
      `  Resuming is not supported. Start a fresh run with: bash skills/qa-browser-test/scripts/run.sh --qa-plan <path> ...\n`
    )
    process.exit(2)
  }

  // Check if already completed — untracked post-completion stages (repro_report,
  // suggestion_generation) are rebuilt unconditionally and must bypass this guard.
  const POST_COMPLETION_STAGES = new Set(['repro_report', 'suggestion_generation'])
  if (isRunCompleted(state.task) && !POST_COMPLETION_STAGES.has(opts.stage)) {
    console.log(`Run ${state.task.run_id} is already completed.`)
    return
  }

  // Thread profile opts from envParserCli through to stage handlers
  const profileOpts = opts.profiles || {}
  const defaultRegistryPath = join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')
  const stageOpts = {
    ...opts,
    registryPath: profileOpts.registryPath || opts.profileRegistry || defaultRegistryPath,
    cliDefault: profileOpts.cliDefault || opts.profileCliDefault || null,
    flagOverrides: profileOpts.overrides || {},
    supportingOverrides: profileOpts.supporting || {},
    // runtimeProfiles intentionally mirrors flagOverrides: CLI flag-overrides are the
    // only runtime source available here, so they serve double duty — filling in missing
    // fields (via flagOverrides in mergeLayered) and driving conflict detection against
    // the registry (via runtimeProfiles in detectConflicts).
    runtimeProfiles: profileOpts.overrides || {},
  }

  try {
    state = await handler(state, stageOpts)
    await saveState(state)
  } catch (err) {
    if (err?.type === 'SpawnSignal') {
      console.log(`SPAWN_MANIFEST: ${err.manifestPath}`)
      return
    }
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'error', {
      stage: opts.stage,
      message: err.message,
      stack: err.stack?.split('\n').slice(0, 3).join(' | '),
    }))
    throw err
  }
}
