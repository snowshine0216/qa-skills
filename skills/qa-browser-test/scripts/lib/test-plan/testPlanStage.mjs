// skills/qa-browser-test/scripts/lib/test-plan/testPlanStage.mjs
// Slice 5 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: loadPendingRewriteRequests and the test_plan stage
// driver, runTestPlan.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { readEvents, appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { finishStageWithEvent, beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { generateCoverageExecutionManifest } from '../coverage-contract/manifestGeneration.mjs'
import { projectV3Scenarios } from '../coverage-contract/v3DispatchProjection.mjs'
import { runProgressPlanningStage } from '../pipeline/progressPlanningStage.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
import { debugAppend, formatDebugEntry, formatProblemEntry } from '../run-context/debugLog.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { buildRewritePrompt, buildTestPlanPrompt, buildTestPlanManifest } from './testPlanBuilder.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'

// Task 14 (Increment 3 — "Add structured per-shard qualitative review"): the
// side-channel through which the review stage's structured rewriteRequests reach
// the NEXT test_plan wave. runProgressPlanningStage's own contract is that
// rewriteRequests are always CALLER-supplied ("this stage never reads them off
// disk") — this reconstructs that caller-supplied list from the events log
// (`review_rewrite_requested`, appended by shardedReviewStage.mjs the moment a
// shard FAILs review) instead of a second, redundant persisted side file — the
// event log is already the durable, single source of truth for every rewrite
// request ever issued. Every event is included, not just ones with no matching
// `planner_rewrite_dispatched` yet: runProgressPlanningStage's own attempt
// counting (keyed per requestId) needs to see the SAME still-active request on
// every call to dispatch attempt 2, 3, ... — excluding an already-dispatched-once
// request here would silently stop it from ever being retried. Staleness
// (`baseShardSha256` no longer matching current canonical bytes, e.g. because the
// shard was already promoted) is independently re-checked by
// runProgressPlanningStage's own `activeRewritesByShardId` on every call, so
// returning the full history here is always safe.
async function loadPendingRewriteRequests(runDir) {
  const events = await readEvents(runDir)
  return events
    .filter((e) => e.kind === 'review_rewrite_requested')
    .map((e) => ({
      requestId: e.request_id, shardId: e.shard_id, allowedUnitIds: e.allowed_unit_ids,
      feedback: e.feedback, reviewRound: e.review_round, baseShardSha256: e.base_shard_sha256,
    }))
}

export async function runTestPlan(state, opts) {
  const { task, run } = state
  // v2 detection reuses the SAME signal the coverage-contract gate/carry-forward
  // machinery already keys off (generateCoverageExecutionManifest's own return value —
  // null for a v1 run, the frozen manifest for a v2 run, either freshly generated here
  // or read back verbatim from an existing coverage_execution_manifest.json on a
  // resume/rewrite pass). No separate v2-detection code path is introduced.
  const coverageManifest = await generateCoverageExecutionManifest(opts.runDir)
  if (task.stages.test_plan.status === 'completed') return state

  // In enforce mode the validated machine-owned v3 manifest is already the
  // complete execution plan. Project it directly into task state; Stage 3 does
  // not invoke the legacy planner or create a v1/v2 progress store.
  if (coverageManifest?.coverage_contract_version === 3) {
    const projectedTask = { ...task, scenarios: projectV3Scenarios(coverageManifest) }
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(
      projectedTask,
      run,
      'test_plan',
      { runDir: opts.runDir },
    )
    return { ...state, task: completedTask, run: completedRun }
  }

  // Coverage-contract v2 (Task 13, Increment 3 — "Build bounded shard context
  // and resumable planner waves"): the ENTIRE dispatch/resume/retry-budget/
  // completion state machine for a per-shard planner wave lives in
  // progressPlanningStage.mjs — this is a narrow call, not a second copy of
  // it here. `rewriteRequests` (Task 14) is reconstructed straight from the
  // events log (loadPendingRewriteRequests) — empty for a fresh run that has
  // never failed review. V1 (coverageManifest === null) falls through
  // untouched to the pre-existing monolithic builder path below.
  if (coverageManifest) {
    // Fix A1 (Task 2): a FRESH freeze (generateCoverageExecutionManifest, just above)
    // seeds task.scenarios directly on disk with one pending entry per browser unit —
    // but `task` above was captured from `state` BEFORE that write, and
    // runProgressPlanningStage calls saveState at least once before this process exits.
    // Re-sync the in-memory scenarios array from disk so that save can never clobber the
    // freeze-time seed back to the stale pre-freeze array. A resume (no freeze happened
    // this call) reads back the identical array, so this is a no-op in every other case.
    const freshTask = await readJson(join(opts.runDir, 'task.json'), null)
    const syncedState = freshTask ? { ...state, task: { ...task, scenarios: freshTask.scenarios ?? task.scenarios } } : state
    const rewriteRequests = await loadPendingRewriteRequests(opts.runDir)
    return runProgressPlanningStage(syncedState, opts, { rewriteRequests })
  }

  // Read spawn events once — used for retry guard and attempt numbering below.
  const tpSpawnCount = (await readEvents(opts.runDir))
    .filter(e => e.kind === 'spawn' && e.stage === 'test_plan').length

  // Resume check: if stage is in_progress and the progress artifact exists, mark completed
  if (task.stages.test_plan.status === 'in_progress') {
    const mdExists = (await readProgressTextOrNull(opts.runDir)) !== null
    if (mdExists) {
      const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'test_plan', { runDir: opts.runDir })
      return { ...state, task: completedTask, run: completedRun }
    }

    // Output files missing after prior spawn — check retry limit
    if (tpSpawnCount >= MAX_SPAWN_ATTEMPTS) {
      const msg = `test_plan stage failed after ${tpSpawnCount} spawn attempts. Missing: test_progress.md`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `test_plan output missing after spawn attempt ${tpSpawnCount}. Missing: test_progress.md`,
      `Re-emitting spawn manifest (attempt ${tpSpawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read QA plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)

  // Read env info
  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // Read the objects manifest for prerequisite context
  const objectsToCreate = await readObjectsManifest(opts.runDir)

  // Check if this is a rewrite (review_feedback.md exists from prior review loop)
  let feedback = ''
  try {
    feedback = await readFile(join(opts.runDir, 'review_feedback.md'), 'utf8')
  } catch { /* no feedback — first write */ }

  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'test_plan' })

  // Build prompt: rewrite prompt if feedback exists, otherwise fresh prompt.
  // v1 only (coverageManifest is always null here — the v2 branch above already
  // returned) — byte-for-byte the pre-existing behavior.
  const prompt = feedback
    ? buildRewritePrompt(parsedPlan, envInfo, feedback, { strategyTestRunDir }, objectsToCreate, opts.runDir)
    : buildTestPlanPrompt(parsedPlan, envInfo, { strategyTestRunDir }, objectsToCreate, opts.runDir)
  const manifest = buildTestPlanManifest(opts.runDir, prompt)

  // Debug: test plan build
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'test_plan:build', {
    scenarioCount: parsedPlan.scenarios?.length || 0,
    promptLength: prompt.length,
    hasObjectsContext: !!objectsToCreate,
  }))

  // Write manifest
  const manifestPath = join(opts.runDir, 'spawn_manifest_test_plan.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'test_plan', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'test_plan', subagent: 'qa-test-planner',
    attempt: tpSpawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
