// skills/qa-browser-test/scripts/lib/pipeline/initStage.mjs
// The init stage driver, runInit. Relocated verbatim from runStage.mjs by Slice 4
// (Task 9) of its decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/), then decomposed on its own
// terms across five collaborators, each a named step of Stage 1: initSeedLock,
// initSeedValidation, initSeedIngestion, initScaffold, strategyTestBegin. What is left
// here is the wiring and the order.
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { captureOperatorRequest } from '../run-context/operatorRequestCapture.mjs'
import { debugInit } from '../run-context/debugLog.mjs'
import { bindStrategyTestRun } from '../../../../../lib/strategy-test/runBinding.mjs'
import { enforceSeedLock } from './initSeedLock.mjs'
import { ingestSeed } from './initSeedIngestion.mjs'
import { prepareContextDir, writeRunScaffold } from './initScaffold.mjs'
import { beginStrategyTestRun } from './strategyTestBegin.mjs'
import { stampRunStartProvenance } from '../run-context/runIdentity.mjs'
import {
  assertExecutionPolicyPreparationIdentity, prepareExecutionPolicy, readRawCapabilitySource,
} from '../execution-control/rawCapabilitySource.mjs'

async function preparePolicyAuthority(task, opts, policyMode) {
  if (!policyMode) return
  const source = await readRawCapabilitySource(opts.runDir)
  if (source.state !== 'available') throw new Error(`QA_PLAN_INPUT_UNAVAILABLE: ${source.error}`)
  await prepareExecutionPolicy(opts.runDir, policyMode, {
    runId: task.run_id, sourcePlanSha256: source.digest,
  })
}

export async function runInit(state, opts) {
  const { task, run } = state

  // Seed lock guard: must run even when init is already completed (resume scenario).
  // If --objects-to-create is supplied and the seed was locked on a previous run with
  // different content, reject immediately — before any other work. Hoisting the
  // short-circuit below above this call disables the guard on every resume;
  // test/pipeline/initStageOrdering.test.mjs is what refuses to let that happen.
  await enforceSeedLock(opts, task.run_id)

  if (task.stages.init.status === 'completed') return state

  const policyMode = process.env.QA_BROWSER_EXECUTION_POLICY_MODE
  const preparation = policyMode
    ? await assertExecutionPolicyPreparationIdentity(opts.runDir, policyMode, task.run_id) : null

  const { task: updatedTask, run: begunRun } = await beginStageWithEvent(task, run, 'init', { runDir: opts.runDir })
  const runFlags = String(process.env.QA_BROWSER_RUN_FLAGS || '').trim().split(/\s+/).filter(Boolean)
  const updatedRun = stampRunStartProvenance(begunRun, { argv: runFlags })

  await debugInit(opts.runDir, task.run_id || 'unknown')

  const contextDir = await prepareContextDir({ ...opts, executionPolicyMode: policyMode,
    expectedSourceSha256: preparation?.source_plan_sha256 })
  await preparePolicyAuthority(task, opts, policyMode)
  // Scaffolding is written from the POST-ingestion task, so environment.json reflects a
  // seed-derived input rather than the task as it entered the stage.
  const taskWithSeedInputs = await ingestSeed(opts, updatedTask)
  await writeRunScaffold(opts, contextDir, taskWithSeedInputs)
  // Begin the strategy-test run that owns knowledge for this qa-browser-test run.
  // Fails hard on error — no subagent prompt is buildable without strategy_test_run_dir.
  const stRun = beginStrategyTestRun({ runDir: opts.runDir, featureKey: task.run_id })

  // Phase 1c: store the ABSOLUTE run dir plus the checkout it was created in. Storing it
  // repo-root-relative is what stranded BCIN-8194 — resolveRepoRoot() returns the WORKTREE
  // root inside a worktree, so when that worktree was deleted every later stage resolved
  // the same relative path against the main repo, where it had never existed. The fold-in
  // (see strategyTestBegin.mjs) makes stRun.runDir absolute under opts.runDir already, so
  // bindStrategyTestRun's resolve() is a no-op for new runs — it still carries legacy ones.
  const runWithPath = bindStrategyTestRun(updatedRun, { runDir: stRun.runDir, repoRoot: stRun.repoRoot })

  // The operator's verbatim request, captured once. This runs BELOW the
  // already-completed short-circuit above, so a resume never re-captures — which
  // is the behaviour the shared model wants anyway: the first capture is the
  // authoritative one and a later differing text becomes an amendment.
  const { run: runWithRequest } = await captureOperatorRequest(runWithPath)

  const { task: completedTask, run: completedRun } = await finishStageWithEvent(taskWithSeedInputs, runWithRequest, 'init', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}
