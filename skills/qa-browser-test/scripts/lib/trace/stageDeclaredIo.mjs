// PURE: what each qa-browser-test stage declares it reads and writes.
//
// The rule, stated the same way qa-plan-orchestrator's phaseDeclaredIo states
// it: A GUESSED PATH IS STRICTLY WORSE THAN NO DECLARATION. The completeness
// gate turns "declared but absent" into a violation, so a path no branch was
// ever going to write becomes a permanent false one, and a reader who learns to
// ignore one false violation has learned to ignore the check.
//
// INPUTS HAVE TWO SOURCES — the state files every stage reads through loadState,
// and STAGE_INPUTS below. The first was missing entirely, and that was the bug:
// loadState reads task.json and run.json on every stage without exception, so
// TWELVE of the thirteen stages rendered "no input files declared" on a run where
// every one of them had read files. The header this replaces justified each
// absence per stage — profile_collection writes to the registry, review's
// artifacts are content-named under .staging/ — and every one of those
// explanations is about OUTPUTS, never a reason a stage reads nothing.
//
// `declared: false` is the other half of staying honest. A required input and an
// optional read are different claims: the frozen coverage manifest exists only
// on a coverage-contract v2/v3 run and every read of it passes a null default,
// so declaring it required would report the normal v1 shape as a missing input.
// Only `declared: true` counts toward a stage's required-input tally; both are
// traced, because "this stage looked and found nothing" is worth having.
//
// THREE READS ARE DELIBERATELY NOT DECLARED, and none is an oversight:
//
//   execution's test_progress.md (progressRead.mjs's readProgressTextOrNull, via
//   executionStatePreparation.mjs:53) and profile_collection's objects manifest
//   (objectsManifest.mjs's readObjectsManifest, via profileCollectionStage.mjs:36)
//   — both literals are owned by their repository module and by nothing else.
//   test/run-artifacts/repositoryBoundary.test.mjs fails the build on either
//   appearing in a non-allowlisted lib/ module, and this is not on that
//   allowlist; naming them here would break that scan or require loosening it.
//
//   knowledge_save's and suggestion_generation's cost_report.json, which lives
//   under run.strategy_test_run_dir — outside the run dir, resolvable only from
//   run.json, which this pure function is not given. The `invocation` record
//   carries what those stages were called with instead.
//
// All three stages declare the state files, so none of them renders empty. A
// stage with no per-stage row is not a violation; one with a WRONG row is.
import { join } from 'node:path'
import { declaredOutputsFor } from './stageDeclaredOutputs.mjs'

// run-context/workflowState.mjs loadState: `readJson(join(runDir, 'task.json'))`
// and the same for run.json, on every stage without exception. This is the one
// input every stage genuinely shares, and the reason no stage should ever again
// render with an empty input set.
const STATE_FILES = ['task.json', 'run.json']
// init CREATES the state files. On a fresh run they are absent when it opens,
// which is the normal shape rather than a missing input.
const OPTIONAL_STATE_STAGES = new Set(['init'])
const optionalSeedInput = (runDir, activations = {}) => activations.seedOmitted === true
  ? {
      path: join(runDir, 'objects_to_create.seed.json'),
      declared: false,
      artifact_state: 'not_supplied',
      applicability_reason: 'no optional object seed was supplied for this run',
      activation_condition: '--objects-to-create supplies an object seed during init',
      impact: 'dependency classification uses the QA plan and inventory instead',
    }
  : { path: join(runDir, 'objects_to_create.seed.json'), declared: false }
// Per-stage reads the state files do not cover, in the order the stage performs
// them. Every stage the dispatcher serves has an entry — an empty one where the
// state files are the whole story — because Object.hasOwn over THIS table is
// what makes an unknown stage declare nothing, the same guard stageHandlerFor
// uses. test/trace/stageDeclaredIo.test.mjs walks STAGE_HANDLERS to prove no
// stage is missing from it.
const STAGE_INPUTS = {
  // pipeline/initSeedLock.mjs:20 seedLockPath + enforceSeedLock's existsSync on
  // it, and pipeline/initSeedIngestion.mjs's identical guard: present only once
  // a --objects-to-create seed has been locked, so absence is the normal shape
  // of both a first pass and a run with no seed.
  init: (runDir, options) => [
    optionalSeedInput(runDir, options?.activations),
  ],
  // object-provisioning/dependencyClassificationStage.mjs:24 readEvents, then
  // depClassifierDispatch.mjs's readDepClassifierInputs (:32 unguarded readFile
  // of the plan — a missing plan is fatal, it is the classifier's whole input;
  // :33 the env identity).
  dependency_classification: (runDir) => [
    { path: join(runDir, 'events.jsonl'), declared: false },
    { path: join(runDir, 'context', 'qa_plan_input.md'), declared: true },
    { path: join(runDir, 'context', 'environment.json'), declared: true },
  ],
  // Its objects-manifest read is the boundary-owned one described in the header.
  profile_collection: () => [],
  test_objects_manifest: (runDir) => [
    { path: join(runDir, 'objects_to_create', 'manifest.json'), declared: false },
    { path: join(runDir, 'context', 'inventory_reuse_manifest.json'), declared: false },
    { path: join(runDir, 'context', 'qa_plan_input.md'), declared: true },
  ],
  // coverage-contract/manifestGeneration.mjs, which runTestPlan calls before any
  // arm: :48 existsSync + :55 readFile of the plan (absent -> no manifest at
  // all), :57 the existing frozen manifest, :66 the env build identity, :67 the
  // optional policy. Then test-plan/testPlanStage.mjs:41 readEvents for the v1
  // spawn budget.
  test_plan: (runDir) => [
    { path: join(runDir, 'context', 'qa_plan_input.md'), declared: true },
    { path: join(runDir, 'coverage_execution_manifest.json'), declared: false },
    { path: join(runDir, 'context', 'environment.json'), declared: true },
    { path: join(runDir, 'coverage_policy.json'), declared: false },
    { path: join(runDir, 'events.jsonl'), declared: false },
  ],
  // review/reviewStage.mjs:80 readEvents for the spawn budget, then
  // review/shardedReviewStage.mjs:130/138/140 — the frozen manifest, the plan
  // (unguarded readFile), the env identity.
  review: (runDir) => [
    { path: join(runDir, 'events.jsonl'), declared: false },
    { path: join(runDir, 'coverage_execution_manifest.json'), declared: false },
    { path: join(runDir, 'context', 'qa_plan_input.md'), declared: true },
    { path: join(runDir, 'context', 'environment.json'), declared: true },
  ],
  // pipeline/userPlanApprovalStage.mjs:30 reads the frozen manifest to pick the
  // v3 arm; the non-v3 arm is pipeline/progressApprovalStage.mjs, which reads
  // events (:371) and the approval result the operator's subagent wrote (:688),
  // neither of which exists before the first dispatch.
  user_plan_approval: (runDir) => [
    { path: join(runDir, 'coverage_execution_manifest.json'), declared: false },
    { path: join(runDir, 'events.jsonl'), declared: false },
    { path: join(runDir, 'user_approval_result.json'), declared: false },
  ],
  // object-provisioning/objectFreshnessReconcile.mjs:52 (the v3 freshness gate's
  // frozen manifest) and objectCreationStage.mjs:49 readEvents for the attempt
  // counter.
  object_creation: (runDir) => [
    { path: join(runDir, 'coverage_execution_manifest.json'), declared: false },
    { path: join(runDir, 'events.jsonl'), declared: false },
  ],
  // pipeline/executionStage.mjs:53 (the v3 detection read) and
  // executionStatePreparation.mjs:59/:106 — the same frozen manifest and the env
  // identity. Its test_progress.md read is the boundary-owned one described in
  // the header. pipeline/executionStageLifecycle.mjs:37 readEvents.
  execution: (runDir) => [
    { path: join(runDir, 'coverage_execution_manifest.json'), declared: false },
    { path: join(runDir, 'context', 'environment.json'), declared: true },
    { path: join(runDir, 'events.jsonl'), declared: false },
  ],
  knowledge_save: () => [],
  // run-reporting/finalReportStage.mjs:45 existsSync on the report itself (the
  // resume arm: the subagent already wrote it), :51 readEvents for the spawn
  // budget, :56 the frozen manifest for the scenario tally.
  final_report: (runDir) => [
    { path: join(runDir, 'final_report.md'), declared: false },
    { path: join(runDir, 'events.jsonl'), declared: false },
    { path: join(runDir, 'coverage_execution_manifest.json'), declared: false },
    { path: join(runDir, 'execution_scope.json'), declared: false },
  ],
  // run-reporting/reproReportBuilder.mjs:291 the frozen manifest, :321 the env
  // identity. final_report.md is declared because buildReproManifest:207 points
  // the qa-repro-reporter subagent at it by absolute path — node names it rather
  // than reading it, and only on the dispatch arm (a run with no failed or
  // blocked scenario returns before the manifest is built), hence optional.
  // Its per-scenario result.json reads are covered by the unit grain, one row
  // per unit, not by a path knowable here.
  repro_report: (runDir) => [
    { path: join(runDir, 'coverage_execution_manifest.json'), declared: false },
    { path: join(runDir, 'context', 'environment.json'), declared: true },
    { path: join(runDir, 'final_report.md'), declared: false },
  ],
  suggestion_generation: () => [],
  // defect-detection/githubIssuesStage.mjs:33 readDefects + :40 existsSync — a
  // run that found no product defect never writes the store, which is the
  // normal shape rather than a missing input.
  github_issues: (runDir) => [
    { path: join(runDir, 'product_defects.jsonl'), declared: false },
  ],
}

const stateInputs = (stage, runDir) => STATE_FILES.map((name) => ({
  path: join(runDir, name),
  declared: !OPTIONAL_STATE_STAGES.has(stage),
}))

const directed = (direction, entry) => ({
  direction, path: entry.path ?? entry, declared: entry.declared ?? direction === 'out',
  ...(entry.artifact_state ? {
    artifact_state: entry.artifact_state, applicability_reason: entry.applicability_reason,
    activation_condition: entry.activation_condition, impact: entry.impact,
  } : {}),
})

/**
 * Pure: `[{ direction, path, declared }]` for one stage — inputs first, in the
 * order the stage reads them, then outputs.
 *
 * `Object.hasOwn` for the same reason stageHandlerFor uses it: STAGE_INPUTS is
 * an object literal, so a bare lookup of `constructor` or `toString` answers
 * with an inherited function, and calling it would produce an io declaration out
 * of nothing.
 */
export function declaredStageIo(stage, runDir, options = {}) {
  if (!Object.hasOwn(STAGE_INPUTS, stage)) return []
  const inputs = [...stateInputs(stage, runDir), ...STAGE_INPUTS[stage](runDir, options)]
  const outputs = declaredOutputsFor(stage, runDir, options)
  return [
    ...inputs.map((entry) => directed('in', entry)),
    ...outputs.map((entry) => directed('out', entry)),
  ]
}
