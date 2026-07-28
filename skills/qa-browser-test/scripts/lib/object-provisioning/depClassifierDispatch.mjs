// skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierDispatch.mjs
// The dispatch tail of the dependency_classification stage: read the classifier's
// inputs, build and write its spawn manifest, and hand the run to the orchestrator.
// Split out of object-provisioning/dependencyClassificationStage.mjs's
// runDependencyClassification, which Slice 4 of the runStage.mjs decomposition had
// relocated verbatim (see docs/2026-07-27-qa-browser-test-runstage-decomposition/).
import { readFile, mkdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { saveState, beginStageWithEvent } from '../run-context/workflowState.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildDepClassifierManifest } from './depClassifierBuilder.mjs'
import { classifierStagingOutputPath } from './classifierPromotion.mjs'
import { buildStage2SeedAwarePrompt } from './seedAwarePrompt.mjs'

/**
 * Reads this stage's two inputs by absolute path under runDir: the QA plan the
 * classifier works from, and the envs structure Stage 1 wrote so it knows which roles
 * are configured. These are exactly the two entries trace/stageDeclaredIo.mjs declares
 * for `dependency_classification`, and its completeness gate turns a declared-but-absent
 * path into a violation — so this pair is a contract, not an implementation detail.
 *
 * A missing environment.json degrades to {} (readJson's ENOENT-only fallback); a missing
 * QA plan is fatal, because it is the classifier's whole input.
 */
export async function readDepClassifierInputs(runDir) {
  const qaPlanText = await readFile(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')
  const envInfo = await readJson(join(runDir, 'context', 'environment.json'), {})
  return { qaPlanText, envInfo, parsedPlan: parseQaPlan(qaPlanText) }
}

/**
 * Emits a fresh spawn manifest for qa-dep-classifier and hands off. Always throws
 * spawnSignal — the orchestrator dispatches the manifest and re-enters this stage.
 *
 * `spawnCount` is the number of attempts already on disk, so this dispatch records
 * itself as `spawnCount + 1`.
 */
export async function dispatchDepClassifier(state, runDir, spawnCount) {
  const { task, run } = state
  const { qaPlanText, envInfo, parsedPlan } = await readDepClassifierInputs(runDir)
  const strategyTestRunDir = await assertStrategyTestRunUsable(run, {
    repoRoot: resolveRepoRoot(), stage: 'dependency_classification',
  })

  // Task 8: create the staging directory ahead of dispatch so the prompt's "the directory
  // already exists; do not create it" instruction (depClassifierBuilder.mjs) holds true —
  // the classifier only ever writes its output file, never a directory.
  await mkdir(dirname(classifierStagingOutputPath(runDir)), { recursive: true })

  const prompt = await buildStage2SeedAwarePrompt({
    qaPlanText, issueKey: task.run_id, runDir, strategyTestRunDir, envInfo,
  })
  const manifest = buildDepClassifierManifest(runDir, prompt)

  await debugAppend(runDir, formatDebugEntry(nowIso(), 'dependency_classification:build', {
    scenarioCount: parsedPlan.scenarios?.length || 0,
    promptLength: prompt.length,
  }))

  const manifestPath = join(runDir, 'spawn_manifest_dep_classifier.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'dependency_classification', { runDir })
  await appendSpawnEvent(runDir, {
    stage: 'dependency_classification', subagent: 'qa-dep-classifier',
    attempt: spawnCount + 1, manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
