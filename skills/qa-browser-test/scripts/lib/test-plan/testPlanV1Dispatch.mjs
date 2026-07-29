// skills/qa-browser-test/scripts/lib/test-plan/testPlanV1Dispatch.mjs
// The v1 (monolithic) planner dispatch, split out of test-plan/testPlanStage.mjs's
// runTestPlan under the qa-browser-test size ratchet. This is the pre-existing
// whole-document path: one prompt, one spawn manifest, one qa-test-planner subagent
// writing a single test_progress.md. Coverage-contract v2 replaced it with a
// per-shard wave (pipeline/progressPlanningStage.mjs) and v3 with a projection of a
// machine-owned manifest, but v1 runs are untouched by either and still land here.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { buildRewritePrompt, buildTestPlanPrompt, buildTestPlanManifest } from './testPlanBuilder.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'

/**
 * I/O: everything the v1 prompt is built from. `feedback` is '' on a first write —
 * the read swallows EVERY failure, not just a missing file, which is behavior this
 * module's tests pin rather than a distinction the catch makes.
 */
async function loadV1PlannerInputs(runDir, run) {
  // Read QA plan
  const qaPlanPath = join(runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)

  // Read env info
  const envInfo = await readJson(join(runDir, 'context', 'environment.json'), {})

  // Read the objects manifest for prerequisite context
  const objectsToCreate = await readObjectsManifest(runDir)

  // Check if this is a rewrite (review_feedback.md exists from prior review loop)
  let feedback = ''
  try {
    feedback = await readFile(join(runDir, 'review_feedback.md'), 'utf8')
  } catch { /* no feedback — first write */ }

  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'test_plan' })
  return { parsedPlan, envInfo, objectsToCreate, feedback, strategyTestRunDir }
}

/**
 * I/O: build the prompt, write the manifest, open the stage, record the attempt,
 * persist, hand off. ALWAYS ends in a SpawnSignal — the v1 planner is a subagent
 * dispatch, so there is no in-process completion path out of here.
 */
export async function dispatchV1Planner(state, opts, spawnCount) {
  const { task, run } = state
  const { parsedPlan, envInfo, objectsToCreate, feedback, strategyTestRunDir } =
    await loadV1PlannerInputs(opts.runDir, run)

  // Build prompt: rewrite prompt if feedback exists, otherwise fresh prompt.
  // Byte-for-byte the pre-existing behavior — the caller reaches this only when
  // generateCoverageExecutionManifest returned null, so there is never a manifest
  // in scope to consult here.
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
    attempt: spawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
