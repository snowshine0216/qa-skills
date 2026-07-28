// CLI entry point: dispatches to individual stage functions.
// Usage: node scripts/lib/pipeline/runStage.mjs <stage> <runDir> [--qa-plan <path>] [--objects-to-create <path>] [--scenario-timeout <min>] [--scenario-filter <ids>]
//
// Envs flow via `QA_BROWSER_ENVS_JSON` (written by envParserCli.mjs); this script does
// not accept `--env-url` or `--user` directly (removed in the multi-env refactor).
//
// Follows the runPhase.mjs pattern from qa-plan-orchestrator:
// - Loads state from runDir
// - Runs the requested stage
// - Saves state
// - Emits SPAWN_MANIFEST: <path> when a subagent is needed, then exits

import { join, dirname, basename } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import {
  loadState, saveState, defaultTask, defaultRun,
  updateStageStatus, isRunCompleted,
  beginStage, finishStage,
  beginStageWithEvent, finishStageWithEvent,
} from '../run-context/workflowState.mjs'
import { runProgressApprovalStage } from './progressApprovalStage.mjs'
import { readJson, writeJson, fileExists, nowIso } from '../../../../../lib/json-io.mjs'
import { isDebugMode, debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { loadRegistry, deleteProfile, saveRegistry } from '../environment/profileRegistry.mjs'
import { buildProfilesManifest } from '../environment/profilesStageBuilder.mjs'
// NOTE: appendScenarioStartEvent is deliberately NOT imported here (#374) — Stage 6 manifest
// emission must not charge a retry attempt. runStageMarkDispatched.mjs owns that transition.
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { assertSafeUnitName, objectContainerDir } from '../unit-commit/unitContainer.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { spawnSignal } from './spawnSignal.mjs'
import { runInit } from './initStage.mjs'
import { runDependencyClassification } from '../object-provisioning/dependencyClassificationStage.mjs'
import { runObjectCreation } from '../object-provisioning/objectCreationStage.mjs'
import { runTestPlan } from '../test-plan/testPlanStage.mjs'
import { runExecution } from './executionStage.mjs'
import { runKnowledgeSave } from './knowledgeSaveStage.mjs'
import { runFinalReport } from '../run-reporting/finalReportStage.mjs'
import { runReproReport, runSuggestionGeneration, runGithubIssues } from '../run-reporting/postCompletionStages.mjs'
import { runReview } from '../review/reviewStage.mjs'
import { assertV3RolloutMode } from '../coverage-contract/v3RolloutGuard.mjs'
// Re-exported (not just imported) because runReview used to be declared directly in
// this file with its own `export` keyword — reviewExhaustionCleanup.test.mjs and
// review/reviewExhaustion.test.mjs both resolve it off runStage.mjs's own module
// namespace, and Slice 3 (see docs/2026-07-27-qa-browser-test-runstage-decomposition/)
// relocated the declaration without changing either call site.
export { runReview }

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

// Parse CLI args
function parseArgs(argv) {
  const [stage, runDir, ...rest] = argv
  const opts = { stage, runDir }

  // write-meta has a positional <scenarioId> before flags
  let startIdx = 0
  if (stage === 'write-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.scenarioId = rest[0]
    startIdx = 1
  }
  if (stage === 'write-object-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.objectName = rest[0]
    startIdx = 1
  }
  if (stage === 'update-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.metaId = rest[0]
    startIdx = 1
  }
  if ((stage === 'mark-object-dispatched' || stage === 'mark-scenario-dispatched') && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.unitId = rest[0]
    startIdx = 1
  }
  if (stage === 'write-standalone-usage' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.fileId = rest[0]
    startIdx = 1
  }

  for (let i = startIdx; i < rest.length; i += 1) {
    if (rest[i] === '--qa-plan') { opts.qaPlan = rest[++i] }
    else if (rest[i] === '--objects-to-create') { opts.objectsToCreate = rest[++i] }
    else if (rest[i] === '--env-url' || rest[i] === '--user' || rest[i] === '--credentials') {
      console.error(`runStage.mjs: ${rest[i]} was removed in the multi-env refactor. Callers must pass env config via QA_BROWSER_ENVS_JSON (set by run.sh via envParserCli.mjs).`)
      process.exit(2)
    }
    else if (rest[i] === '--scenario-timeout') { opts.scenarioTimeout = Number(rest[++i]) || 10 }
    else if (rest[i] === '--scenario-filter') { opts.scenarioFilter = rest[++i] }
    // write-meta flags (Block 1 / 3 post-dispatch contract)
    else if (rest[i] === '--wiki-articles') { opts.wikiArticles = Number(rest[++i]) || 0 }
    else if (rest[i] === '--lessons-in') { opts.lessonsIn = Number(rest[++i]) || 0 }
    else if (rest[i] === '--lessons-out') { opts.lessonsOut = Number(rest[++i]) || 0 }
    else if (rest[i] === '--agent-name') { opts.agentName = rest[++i] }
    else if (rest[i] === '--agent-runtime') { opts.agentRuntime = rest[++i] }
    else if (rest[i] === '--fallback-used') { opts.fallbackUsed = rest[++i] === 'true' }
    else if (rest[i] === '--started-at') { opts.startedAt = rest[++i] }
    else if (rest[i] === '--completed-at') { opts.completedAt = rest[++i] }
    else if (rest[i] === '--findings-count') {
      rest[++i] // consume value
      console.error(`runStage.mjs: --findings-count was removed in the per-unit rework. Findings are computed automatically by write-object-meta.`)
      process.exit(2)
    }
    else if (rest[i] === '--nothing-durable') { opts.nothingDurable = rest[++i] === 'true' }
    else if (rest[i] === '--created') { opts.created = rest[++i] === 'true' }
    else if (rest[i] === '--object-result-path') { opts.objectResultPath = rest[++i] }
    else if (rest[i] === '--profiles-list') { opts.profilesListMode = true }
    else if (rest[i] === '--profiles-delete') { opts.profilesDeleteMode = rest[++i] }
    else if (rest[i] === '--profile-registry') { opts.profileRegistry = rest[++i] }
    else if (rest[i] === '--profile') { opts.profileCliDefault = rest[++i] }
    else if (rest[i] === '--subagent') { opts.subagent = rest[++i] }
    else if (rest[i] === '--manifest-path') { opts.manifestPath = rest[++i] }
    // #374: kept RAW. `Number(x) || 1` mapped '0', '-1', 'abc' and absent alike onto 1,
    // silently mis-booking the retry budget. The sub-command handlers validate via
    // parseAttemptArg and fail loudly instead.
    else if (rest[i] === '--attempt') { opts.attempt = rest[++i] }
    else if (rest[i] === '--generation') { opts.generation = rest[++i] }
    else if (rest[i] === '--parallel') { opts.parallel = rest[++i] === 'true' }
    // waive-gate flags (Phase 2a) — a waiver must name the gate, say why, and name a human.
    else if (rest[i] === '--gate') { opts.gate = rest[++i] }
    else if (rest[i] === '--reason') { opts.reason = rest[++i] }
    else if (rest[i] === '--approved-by') { opts.approvedBy = rest[++i] }
    // reingest-unit flag (Phase 1b) — the explicit escape hatch that replaces hand-editing
    // coverage_v3_unit_journal.json.
    else if (rest[i] === '--unit-id') { opts.unitId = rest[++i] }
  }
  // Also read from env vars (set by run.sh)
  if (!opts.scenarioFilter && process.env.SCENARIO_FILTER) { opts.scenarioFilter = process.env.SCENARIO_FILTER }
  return opts
}

// True when caller asked us to retry stages that were previously skipped.
// Set by run.sh --reconcile-progress (RECONCILE_PROGRESS=1) or by an explicit
// QA_BROWSER_RETRY_SKIPPED=1 escape hatch.
function shouldRetrySkipped() {
  return process.env.RECONCILE_PROGRESS === '1' || process.env.QA_BROWSER_RETRY_SKIPPED === '1'
}

// Pure: return a new task with any 'skipped' stages converted back to 'pending',
// clearing their skipped_reason. Idempotent — if no stage is skipped the input
// task is returned unchanged. Used by --reconcile-progress for after-the-fact replays.
function liftSkippedToPending(task) {
  const updated = { ...task.stages }
  let changed = false
  for (const [k, v] of Object.entries(updated)) {
    if (v?.status === 'skipped') {
      updated[k] = { ...v, status: 'pending', skipped_reason: undefined }
      changed = true
    }
  }
  return changed ? { ...task, stages: updated, status: 'in_progress' } : task
}

// --- Stage implementations ---

export async function runProfileCollection(state, opts) {
  const { task, run } = state
  if (task.stages.profile_collection?.status === 'completed') return state

  // Resume check: if in_progress and profiles_snapshot.json exists → complete
  if (task.stages.profile_collection?.status === 'in_progress') {
    const snapshotExists = await fileExists(join(opts.runDir, 'profiles_snapshot.json'))
    if (snapshotExists) {
      const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
      return { ...state, task: completedTask, run: completedRun }
    }
  }

  const objectsToCreate = await readObjectsManifest(opts.runDir) ?? { strategy_objects: [], standalone_files: [] }
  const registry = await loadRegistry(opts.registryPath)

  const manifest = buildProfilesManifest({
    runId: task.run_id,
    runDir: opts.runDir,
    registryPath: opts.registryPath,
    objectsToCreate,
    registry,
    runtimeProfiles: opts.runtimeProfiles || {},
    flagOverrides: opts.flagOverrides || {},
    cliDefault: opts.cliDefault || null,
    supportingOverrides: opts.supportingOverrides || {},
  })

  const needsPrompt = manifest.profiles.some((p) => p.missing.length > 0 || p.conflicts.length > 0)

  if (manifest.profiles.length === 0) {
    const { task: t, run: r } = await finishStageWithEvent(task, run, 'profile_collection', {
      runDir: opts.runDir,
      status: 'skipped',
      skipped_reason: 'no strategy objects require profiles',
    })
    await saveState({ ...state, task: t, run: r })
    return { ...state, task: t, run: r }
  }

  if (needsPrompt && task.flags?.skip_confirm) {
    const missingByProfile = manifest.profiles
      .filter((p) => p.missing.length > 0 || p.conflicts.length > 0)
      .map((p) => `${p.name}: missing [${p.missing.join(', ')}]${p.conflicts.length ? `, conflicts on [${p.conflicts.map((c) => c.field).join(', ')}]` : ''}`)
      .join('; ')
    throw new Error(
      `profile_collection: cannot prompt under --skip-confirm. Missing fields — ${missingByProfile}. Populate the registry or pass --profile-* flags.`,
    )
  }
  if (!needsPrompt && manifest.profiles.length > 0) {
    // Auto-complete: write snapshot directly and advance
    const runDefault = opts.cliDefault
      || registry.default_profile
      || (manifest.profiles[0]?.name ?? null)
    const snapshot = {
      version: 1,
      default_profile: runDefault,
      profiles: Object.fromEntries(manifest.profiles.map((p) => [p.name, p.known])),
    }
    await writeJson(join(opts.runDir, 'profiles_snapshot.json'), snapshot)
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
    await saveState({ ...state, task: completedTask, run: completedRun })
    return { ...state, task: completedTask, run: completedRun }
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_profiles.json')
  await writeJson(manifestPath, manifest)
  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, { stage: 'profile_collection', subagent: 'orchestrator', attempt: 1, manifest_path: manifestPath, timestamp: nowIso() })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

// --- Coverage-contract v2: immutable manifest generation (Task 3, ADR 0024) ---
//
// Wired at the boundary between dependency_classification (Stage 2, which owns exact
// fixture bindings) and test_plan (Stage 3, which must never plan an execution unit the
// manifest does not own). A v1 run — no `Iterates:` declarations at all — produces no
// v2 manifest; its existing scenario-NN path is untouched. A v2 run is detected from the
// SOURCE PLAN alone (whether it declares `Iterates:`), never from whether Stage 2 happened
// to produce bindings — ADR 0024's "no coverage is silently dropped" principle means a
// plan that declares Iterates: but whose bindings are missing/incomplete must hard-fail
// through the validateFixtureCoverage gate below, not silently degrade to the v1 path.
// Idempotent by file existence — BUT idempotent never means "trust the file blindly":
// every resume re-derives the manifest from the CURRENT source plan + Stage-2 bindings
// and compares content_hash against what's on disk (ADR 0024 decision 1/12 — a
// source/fixture change must create a new manifest revision, never silently reuse a
// stale one). Unchanged inputs hash-match and the existing file is returned verbatim,
// untouched (true idempotence). Changed inputs hash-mismatch and this throws rather
// than silently reusing OR silently overwriting — see assertManifestNotStale below.
// Regenerating an existing manifest revision on purpose (e.g. `--refine`-style
// re-planning) is still a future task's explicit action, not this function's job.

// user_plan_approval (Task 16, Increment 3 — "Bind whole-plan user approval to
// an immutable snapshot"): the ENTIRE dispatch/resume/digest-binding/feedback-
// routing state machine lives in pipeline/progressApprovalStage.mjs — a narrow
// call, not a second copy of it here (mirrors runTestPlan's delegation to
// runProgressPlanningStage and runReview's delegation to
// runShardedReviewStage). Wired directly into STAGE_HANDLERS below as
// `user_plan_approval: runProgressApprovalStage`.

async function runUserPlanApprovalStage(state, opts) {
  const manifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (manifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    const { runV3ApprovalStage } = await import('./v3ApprovalStage.mjs')
    return runV3ApprovalStage(state, opts)
  }
  return runProgressApprovalStage(state, opts)
}

// --- Main dispatch ---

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

async function main() {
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

import { realpathSync } from 'node:fs'

// Resolve symlinks so the main guard works when invoked via a symlinked path.
const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()

if (import.meta.url === `file://${_realArgv1}`) {
  // Handle 'run-stage profile_collection' subcommand for subprocess testing
  if (process.argv[2] === 'run-stage' && process.argv[3] === 'profile_collection') {
    const argv = process.argv.slice(4)
    const runDirIdx = argv.indexOf('--run-dir')
    const registryIdx = argv.indexOf('--registry')
    const runDir = runDirIdx !== -1 ? argv[runDirIdx + 1] : null
    const registryPath = registryIdx !== -1 ? argv[registryIdx + 1] : null
    if (!runDir) { console.error('--run-dir required'); process.exit(1) }
    ;(async () => {
      try {
        const state = await loadState(runDir, { runId: 'smoke', qaPlanPath: '', envs: null })
        await runProfileCollection(state, {
          runDir,
          registryPath,
          cliDefault: null,
          flagOverrides: {},
          runtimeProfiles: {},
          supportingOverrides: {},
        })
      } catch (err) {
        if (err?.type === 'SpawnSignal') {
          console.log(`SPAWN_MANIFEST: ${err.manifestPath}`)
          process.exit(0)
        }
        console.error(err.message)
        process.exit(1)
      }
    })()
  } else {
    main().catch((err) => {
      console.error(err.message)
      process.exit(1)
    })
  }
}

// ---------------------------------------------------------------------------
// Post-dispatch helpers: scenario metadata write + verification (Block 1 / 3)
// ---------------------------------------------------------------------------

/**
 * I/O: write scenario_meta_<id>.json to runDir.
 * Called by the orchestrator agent after each scenario dispatch (via SKILL.md instruction),
 * and exported for use in tests as a fixture helper.
 *
 * @deprecated Writes the pre-2026-05 root-level layout (scenario_meta_<id>.json).
 *   Retained only for backward-compatible test fixtures. New code must use commitUnit.
 * @param {string} runDir - Absolute path to the run directory
 * @param {string} scenarioId - e.g. 'scenario-03'
 * @param {object} fields - { wiki_articles, lessons_in, lessons_out, agent_name,
 *                            agent_runtime, fallback_used, started_at, completed_at }
 */
export async function writeScenarioMeta(runDir, scenarioId, fields = {}) {
  const meta = {
    scenario_id: scenarioId,
    wiki_articles: fields.wiki_articles ?? 0,
    lessons_in: fields.lessons_in ?? 0,
    lessons_out: fields.lessons_out ?? 0,
    agent_name: fields.agent_name ?? 'qa-scenario-executor',
    agent_runtime: fields.agent_runtime ?? 'copilot',
    fallback_used: fields.fallback_used ?? false,
    started_at: fields.started_at ?? null,
    completed_at: fields.completed_at ?? null,
    findings_captured: fields.findings_captured ?? null,
    nothing_durable: fields.nothing_durable ?? false,
  }
  await writeJson(join(runDir, `scenario_meta_${scenarioId}.json`), meta)
}

/**
 * I/O: write object_meta_<name>.json. Stage-5 analogue of writeScenarioMeta.
 * @deprecated Writes the pre-2026-05 root-level layout (object_meta_<name>.json).
 *   Retained only for backward-compatible test fixtures. New code must use commitUnit.
 */
export async function writeObjectMeta(runDir, objectName, fields = {}) {
  assertSafeUnitName(objectName, 'objectName')
  const meta = {
    object_name: objectName,
    object_result_path: fields.object_result_path ?? null,
    created: fields.created ?? false,
    findings_captured: fields.findings_captured ?? null,
    nothing_durable: fields.nothing_durable ?? false,
    agent_name: fields.agent_name ?? 'qa-object-creator',
    agent_runtime: fields.agent_runtime ?? 'copilot',
    fallback_used: fields.fallback_used ?? false,
    written_at: nowIso(),
  }
  await writeJson(join(runDir, `object_meta_${objectName}.json`), meta)
}

/**
 * I/O: verify scenario_meta_<id>.json for silent-fallback usage.
 * Returns null when the file is absent (pre-change run compat — no false positive).
 * Returns a result object when the file is present: degraded=true when fallback_used=true
 * and allowFallback=false; degraded=false otherwise. Always includes fallback_used so
 * callers can log it accurately without re-reading the meta file.
 *
 * @param {string} runDir
 * @param {string} scenarioId
 * @param {{ allowFallback?: boolean }} opts
 * @returns {Promise<null | { degraded: boolean, fallback_used: boolean, reason?: string, scenario_id?: string, expected_agent?: string, actual_runtime?: string }>}
 */
export async function verifyScenarioMeta(runDir, scenarioId, { allowFallback = false } = {}) {
  const metaPath = join(runDir, `scenario_meta_${scenarioId}.json`)
  const meta = await readJson(metaPath, null)
  if (!meta) return null  // pre-change run: meta absent — skip, no false positive
  if (meta.fallback_used && !allowFallback) {
    return {
      degraded: true,
      fallback_used: true,
      reason: 'named_agent_fallback',
      scenario_id: scenarioId,
      expected_agent: meta.agent_name ?? 'qa-scenario-executor',
      actual_runtime: meta.agent_runtime ?? 'general-purpose',
    }
  }
  return { degraded: false, fallback_used: meta.fallback_used ?? false }
}
