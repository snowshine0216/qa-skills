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

import { readFile, writeFile, unlink, cp, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname, resolve, basename } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import {
  loadState, saveState, defaultTask, defaultRun,
  updateStageStatus, updateScenarioStatus, isRunCompleted,
  beginStage, finishStage,
  beginStageWithEvent, finishStageWithEvent, resetStage,
} from '../run-context/workflowState.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { parseTestProgress, reconcileScenariosWithTask } from '../progress-tracking/parseTestProgress.mjs'
import { partitionExecutableScenarios } from '../scenario-execution/executableScenarios.mjs'
import { countFindings, formatFindingsSection } from '../unit-commit/findingsTracker.mjs'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt } from '../test-plan/testPlanBuilder.mjs'
import { runProgressPlanningStage } from './progressPlanningStage.mjs'
import { runProgressApprovalStage } from './progressApprovalStage.mjs'
import { buildRubrics, parseReviewResult, buildRewriteFeedback } from '../review/reviewRubrics.mjs'
import { buildReviewPrompt } from '../review/reviewPromptBuilder.mjs'
import { runShardedReviewStage, legacyReviewResultFile, reviewResultSummaryFile } from '../review/shardedReviewStage.mjs'
import { buildDepClassifierPrompt, buildDepClassifierManifest } from '../object-provisioning/depClassifierBuilder.mjs'
// NOTE: inventoryQuery.mjs is imported lazily inside buildStage2SeedAwarePrompt (not at the
// top level) so runStage's other stages don't eagerly pull in the strategy-object-inventory +
// top-level lib/ deps — partial test fixtures (e.g. knowledge_save) don't ship those skills.
import { buildStandaloneFileCreatorRequest } from '../object-provisioning/standaloneFileCreatorBuilder.mjs'
import { buildObjectCreatorRequest } from '../object-provisioning/objectCreatorBuilder.mjs'
import { buildExecutionPlan, buildScenarioPrompt, buildScenarioManifest, buildScenarioBatchManifest, filterByIds, loadExecBriefing } from '../scenario-execution/scenarioRunner.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { derivePhase2PromptOpts, planEndOfRunScratchGc } from '../scenario-execution/phase2Wiring.mjs'
import { deriveSessionName, laneSessionNames } from '../browser-session/sessionName.mjs'
import { assignLanes } from '../browser-session/laneScheduler.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { initProgressFile, updateProgressFile } from '../progress-tracking/progressTracker.mjs'
import { readJson, writeJson, writeJsonAtomic, fileExists, nowIso } from '../../../../../lib/json-io.mjs'
import { isDebugMode, debugInit, debugAppend, formatDebugEntry, formatProblemEntry } from '../run-context/debugLog.mjs'
import { loadRegistry, mergeProfileWithOverrides, deleteProfile, saveRegistry } from '../environment/profileRegistry.mjs'
import { buildProfilesManifest } from '../environment/profilesStageBuilder.mjs'
import { buildPreamble } from '../browser-session/strategyTestPreamble.mjs'
import { seedRunUsageFile } from '../../../../../lib/strategy-test/usageCapture.mjs'
// NOTE: appendScenarioStartEvent is deliberately NOT imported here (#374) — Stage 6 manifest
// emission must not charge a retry attempt. runStageMarkDispatched.mjs owns that transition.
import { appendScenarioEndEvent, appendProgressEvent, appendSpawnEvent, appendAgentCompleteEvent, appendArtifactReadyEvent, appendChecksActivatedEvent, appendReviewRewriteRequestedEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { aggregateRunUsage } from '../run-reporting/runUsageAggregator.mjs'
import { assertSafeUnitName, objectContainerDir, scenarioContainerDir, unitResultPath, unitMetaPath, unitCheckJournalPath, attemptScratchDir, listUnitDirNames } from '../unit-commit/unitContainer.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { normalizeSeed } from '../object-provisioning/seedNormalizer.mjs'
import { buildAuditReport } from '../object-provisioning/auditReportBuilder.mjs'
import { incompleteObjectsAtHandoff, partialObjectsComponentGaps, readObjectsManifest, updateObjectStatus } from '../object-provisioning/objectsManifest.mjs'
import { materializeObjectsSnapshot } from '../object-provisioning/objectsRepository.mjs'
import { promoteClassifierOutput, classifierStagingOutputPath } from '../object-provisioning/classifierPromotion.mjs'
import { readProgress, writeLegacyProgress, materializeProgressSnapshot } from '../progress-tracking/progressRepository.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { validateFixtureCoverage } from '../coverage-contract/fixtureCoverage.mjs'
import { resolveRolloutMode, consumeExecutionContract, buildV3Manifest } from '../coverage-contract/executionContractV3.mjs'
import { assertV3ManifestIntegrity } from '../coverage-contract/v3ManifestIntegrity.mjs'
import { projectV3Scenarios } from '../coverage-contract/v3DispatchProjection.mjs'
import {
  loadV3Runtime,
  ingestV3Results,
  collectV3FeedbackAttempts,
  syncV3TaskScenarios,
  runnableV3Scenarios,
  stateCompatibleV3Scenarios,
  v3Completion,
  appliedGateWaivers,
} from '../coverage-contract/v3ExecutionRuntime.mjs'
import { readGateWaiver } from '../coverage-contract/gateWaiver.mjs'
import { bindStrategyTestRun, assertStrategyTestRunUsable, resolveStrategyTestRunDir } from '../../../../../lib/strategy-test/runBinding.mjs'
import { buildFeedbackResults, writeFeedbackResults } from '../coverage-contract/feedbackRecorder.mjs'
import { buildManifest, buildManifestLegacy } from '../coverage-contract/manifestBuilder.mjs'
import { resolveManifestSchemaVersion } from '../coverage-contract/manifestSchemaVersion.mjs'
import { freezeManifest, carryForwardResults } from '../coverage-contract/manifestFreeze.mjs'
import { validateProjection } from '../coverage-contract/coverageValidator.mjs'
import { classifyGateViolations, buildShardRewriteRequests, MAX_GATE_ROUNDS_PER_SHARD } from '../coverage-contract/gateRouter.mjs'
import { decideReviewExhaustion, extractFailingFindings, buildWaiverRecord, hashReviewText } from '../review/reviewExhaustion.mjs'
import { isUnitEligible, activateAfterFailure, isCheckTerminal } from '../coverage-contract/scheduler.mjs'
import { evaluateUnitEligibility, selectEligibleUnits, findBlockingSetupCheck } from '../coverage-contract/eligibility.mjs'
import { resolveRequirements, buildObjectEntryLookup } from '../coverage-contract/objectRequirements.mjs'
import { deriveStatusFromComponents, hasFailedComponent } from '../object-provisioning/componentReadiness.mjs'
import { computeScratchFingerprint, producedArtifact } from '../coverage-contract/scratchLifecycle.mjs'
import { assertV2ManifestPresence, hasV2Signal } from '../coverage-contract/v2ManifestGuard.mjs'
import { assertObjectsFreshForV3, reconcileObjectsToCreate, everyReferencedObjectDemoted } from '../coverage-contract/v3ObjectReconcile.mjs'
import { buildCoverageSummary, buildSetupStepsCounts } from '../run-context/showStatus.mjs'
import { materializeAndQuarantine } from '../unit-commit/quarantineStore.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

// Max times a stage can emit SPAWN_MANIFEST before erroring out
const MAX_SPAWN_ATTEMPTS = 3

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

// Signal that a spawn manifest is ready (orchestrator will handle dispatch)
function spawnSignal(manifestPath) {
  return Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath })
}

// I/O: the full progress repository read (format/shards included, via
// progress-tracking/progressRepository.mjs) — null when no progress artifact
// exists yet for this run. Never hardcodes the legacy filename here; the
// repository owns that. Propagates PROGRESS_LAYOUT_AMBIGUOUS (a genuine
// fail-closed condition) rather than swallowing it alongside the missing
// case. Task 15: surfaces `.format`/`.shards` too — not just `.assembledText`
// — so the v2 gate's typed-routing step (runCoverageGate/
// routeShardedGateViolation) does not need a second, redundant read to learn
// whether progress is canonical/sharded.
async function readProgressOrNull(runDir) {
  try {
    return await readProgress(runDir)
  } catch (err) {
    if (err.code === 'PROGRESS_MISSING') return null
    throw err
  }
}

// I/O: the progress artifact's assembled text alone — null when no progress
// artifact exists yet. Thin wrapper over readProgressOrNull for the many
// callers that only ever need the text.
//
// Exported (Task 6, checklist 3, A5/A8): prepBatch.mjs reuses this exact read — never a
// re-derived readProgress+PROGRESS_MISSING dance — so it sees the identical hasProgress
// signal runExecution does.
export async function readProgressTextOrNull(runDir) {
  return (await readProgressOrNull(runDir))?.assembledText ?? null
}

// I/O: the on-disk path test_progress.md lives at (or would be created at) for
// `runDir`, resolved via the progress repository instead of a hardcoded literal —
// used only where a caller must hand a concrete path to a legacy I/O helper
// (progress-tracking/progressTracker.mjs) that reads/writes it directly, or as
// a monolith-presence guard (undefined for canonical sharded runs, whose
// sourcePaths carry canonicalDir instead). PROGRESS_MISSING still carries the
// prospective legacy path the repository would resolve to, so this never needs
// to guess.
async function resolveProgressPath(runDir) {
  try {
    return (await readProgress(runDir)).sourcePaths.legacyPath
  } catch (err) {
    if (err.code === 'PROGRESS_MISSING') return err.legacyPath
    throw err
  }
}

// I/O: materialize the current review_result.md — v1's root legacy artifact, or
// (Task 14) v2's derived reviews/test-plan/review_result.md — as an immutable
// content-addressed snapshot. Neither literal filename is embedded here anymore:
// both paths are resolved through shardedReviewStage.mjs (legacyReviewResultFile /
// reviewResultSummaryFile), the module that now owns both review-result artifact
// names (repositoryBoundary.test.mjs's ALLOWLIST). Mirrors runReview's own
// format check — a v2 manifest with a still-legacy-monolith progress store (the
// transitional shape) uses the ROOT artifact, exactly like runReview's v1 branch
// does for it. Throws when no review_result.md exists yet for the run's format (a
// run that has never completed the review stage) — the call site is best-effort
// (`.catch(() => null)`).
async function materializeReviewResultSnapshot(runDir) {
  const progress = await readProgress(runDir).catch((err) => {
    if (err.code === 'PROGRESS_MISSING') return null
    throw err
  })
  const path = progress?.format === 'sharded' ? reviewResultSummaryFile(runDir) : legacyReviewResultFile(runDir)
  const bytes = await readFile(path, 'utf8')
  return materializeDerivedSnapshot({ runDir, stem: 'review_result', extension: 'md', bytes })
}

// Stage-5 handoff completeness guard. Emits a non-silent console.warn listing any objects
// left in a NON-terminal status (not created/partial/failed) — catches pending, in_progress,
// and off-enum values like 'planned' that the created-flag filter may have missed before the
// final report. WARNING only: partial/failed objects are legitimate terminal states and are
// NOT flagged. Works for both legacy and sub-object-v1 (matrix) manifests.
function warnIncompleteObjectsAtHandoff(objectsManifest) {
  const incomplete = incompleteObjectsAtHandoff(objectsManifest)
  if (incomplete.length > 0) {
    const summary = incomplete
      .map((o) => `"${o.name ?? o.id}" (status: ${o.status ?? 'unknown'})`)
      .join(', ')
    console.warn(
      `[object_creation:handoff] ${incomplete.length} object(s) left in non-terminal status at Stage-5 handoff: ${summary}. ` +
      `These were not reached by the executor — verify they were built or mark them failed.`
    )
  }

  // Checklist 2 / Task 6 (fix A4): 'partial' is terminal (never flagged above), but that
  // hides WHICH component(s) kept the object out of 'created' — surface those explicitly
  // (partialObjectsComponentGaps, left unwired by C2.4) so a handoff reader never has to
  // open every partial object's components[] by hand to find the retryable gap.
  const gaps = partialObjectsComponentGaps(objectsManifest)
  if (gaps.length > 0) {
    const summary = gaps
      .map((g) => `"${g.id}" (failed component(s): ${g.failed_component_ids.join(', ')})`)
      .join(', ')
    console.warn(
      `[object_creation:handoff] ${gaps.length} partial object(s) have unverified/failed component(s) at Stage-5 handoff: ${summary}. ` +
      `Re-run Stage 5 to retry the failed component(s) (up to ${MAX_SPAWN_ATTEMPTS} attempts), or accept the partial result.`
    )
  }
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

// Async: build the Stage 2 prompt, switching to audit-and-enrich mode when a normalized seed exists.
// Returns the prompt string. Exported for testing.
export async function buildStage2SeedAwarePrompt({ qaPlanText, issueKey, runDir, strategyTestRunDir, envInfo, repoRoot }) {
  const seedPath = join(runDir, 'objects_to_create.seed.normalized.json')
  let seed = null
  if (existsSync(seedPath)) {
    seed = await readJson(seedPath, null)
  }
  // Best-effort: seed reusable existing objects from strategy-object-inventory so the
  // classifier marks them created:true instead of re-creating them. Degrades to [] on any failure.
  // repoRoot is injectable for tests; production callers omit it -> resolved from git.
  // Lazy import: only the Stage-2 path needs the strategy-object-inventory + lib/ deps.
  const { resolveInventoryMatches } = await import('../object-provisioning/inventoryQuery.mjs')
  const inventoryMatches = await resolveInventoryMatches({ issueKey, planText: qaPlanText, envInfo, repoRoot: repoRoot ?? resolveRepoRoot() })
  return buildDepClassifierPrompt(qaPlanText, issueKey, runDir, { strategyTestRunDir, inventoryMatches }, envInfo, seed)
}

// Pure: throw when any seed entry is missing from the final output or was reclassified.
// Checks: (1) name still present, (2) source is still 'seed', (3) object_type unchanged,
// (4) entry remains in the same array (strategy_objects vs standalone_files).
// Caller handles retry.
export function assertSeedEntriesPreserved(seed, output) {
  const errors = []

  // Build lookup maps for output entries
  const outStrategyByName = new Map((output?.strategy_objects || []).map(e => [e.name, e]))
  const outStandaloneByName = new Map((output?.standalone_files || []).map(e => [e.name, e]))

  for (const e of (seed?.strategy_objects || [])) {
    if (!e.name) continue
    const out = outStrategyByName.get(e.name)
    if (!out) {
      if (outStandaloneByName.has(e.name)) {
        errors.push(`'${e.name}' was reclassified from strategy_objects to standalone_files`)
      } else {
        errors.push(`'${e.name}' dropped from strategy_objects`)
      }
      continue
    }
    if (out.source !== 'seed') {
      errors.push(`'${e.name}' source changed from 'seed' to '${out.source}'`)
    }
    if (e.object_type && out.object_type !== e.object_type) {
      errors.push(`'${e.name}' object_type changed from '${e.object_type}' to '${out.object_type}'`)
    }
  }

  for (const e of (seed?.standalone_files || [])) {
    if (!e.name) continue
    const out = outStandaloneByName.get(e.name)
    if (!out) {
      if (outStrategyByName.has(e.name)) {
        errors.push(`'${e.name}' was reclassified from standalone_files to strategy_objects`)
      } else {
        errors.push(`'${e.name}' dropped from standalone_files`)
      }
      continue
    }
    if (out.source !== 'seed') {
      errors.push(`'${e.name}' source changed from 'seed' to '${out.source}'`)
    }
  }

  if (errors.length > 0) {
    throw new Error(`seed_entry_dropped: ${errors.join('; ')}`)
  }
}

async function runInit(state, opts) {
  const { task, run } = state

  // Seed lock guard: must run even when init is already completed (resume scenario).
  // If --objects-to-create is supplied and the seed was locked on a previous run with
  // different content, reject immediately — before any other work.
  if (opts.objectsToCreate) {
    const seedTargetPath = join(opts.runDir, 'objects_to_create.seed.json')
    const seedNormalizedPathGuard = join(opts.runDir, 'objects_to_create.seed.normalized.json')
    if (existsSync(seedTargetPath)) {
      const incoming = await readFile(opts.objectsToCreate, 'utf8')
      const existing = await readFile(seedTargetPath, 'utf8')
      if (incoming !== existing) {
        throw new Error(
          `Stage 1: seed already locked for this run (${seedTargetPath}). ` +
          `Re-passing --objects-to-create with a different file is not supported. Start a fresh run instead.`
        )
      }
      // Re-normalize if the deterministic sidecar is missing or corrupt (Stage 2 reads it;
      // a lost sidecar would strand the run even on resume after init is completed).
      let sidecarOk = false
      if (existsSync(seedNormalizedPathGuard)) {
        try { JSON.parse(await readFile(seedNormalizedPathGuard, 'utf8')); sidecarOk = true } catch { sidecarOk = false }
      }
      if (!sidecarOk) {
        const lockedRaw = JSON.parse(existing)
        const runIdForNorm = task.run_id || 'UNKNOWN'
        await writeJson(seedNormalizedPathGuard, normalizeSeed(lockedRaw, runIdForNorm))
      }
    }
  }

  if (task.stages.init.status === 'completed') return state

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'init', { runDir: opts.runDir })

  await debugInit(opts.runDir, task.run_id || 'unknown')

  const contextDir = join(opts.runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  if (opts.qaPlan) {
    await cp(opts.qaPlan, join(contextDir, 'qa_plan_input.md'))
    // Task 7 (coverage-contract v3): the planner writes qa_execution_contract.json
    // ATOMICALLY next to qa_plan_final.md — when it exists beside the supplied
    // plan, carry it into the run's context so the rollout gate
    // (resolveExecutionContractForRun) can consume it. Absence is the normal
    // old-plan case: legacy v1/v2 executes untouched.
    const sidecarSource = join(dirname(opts.qaPlan), 'qa_execution_contract.json')
    if (existsSync(sidecarSource)) {
      await cp(sidecarSource, join(contextDir, 'qa_execution_contract.json'))
    }
  }

  // --- Seed ingestion (Stage 1) ---
  // When --objects-to-create is supplied, validate + copy + normalize the seed file.
  // The normalized result is written as a deterministic sidecar for Stage 2 to read.
  const seedTargetPath = join(opts.runDir, 'objects_to_create.seed.json')
  const seedNormalizedPath = join(opts.runDir, 'objects_to_create.seed.normalized.json')

  let taskWithSeedInputs = updatedTask
  if (opts.objectsToCreate) {
    if (existsSync(seedTargetPath)) {
      // Same seed on resume — sidecar recovery already handled in the lock guard above.
    } else {
      let raw
      try {
        raw = JSON.parse(await readFile(opts.objectsToCreate, 'utf8'))
      } catch (err) {
        throw new Error(`Stage 1: seed file failed to parse as JSON (${opts.objectsToCreate}): ${err.message}`)
      }
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error(
          `Stage 1: --objects-to-create must be a JSON object, got: ${
            raw === null ? 'null' : Array.isArray(raw) ? 'array' : typeof raw
          }`
        )
      }
      const RECOGNIZED = ['dashboards', 'personal_views', 'documents', 'users', 'standalone_files', 'strategy_objects', 'objects']
      const isMatrix = raw.schema_version === 'sub-object-v1' && Array.isArray(raw.objects)
      const hasAny = isMatrix || RECOGNIZED.some(k => Array.isArray(raw[k]) && raw[k].length > 0)
      if (!hasAny) {
        throw new Error(
          `Stage 1: --objects-to-create has no recognized top-level array (expected one of: ${RECOGNIZED.join(', ')}, ` +
          `or schema_version "sub-object-v1" with an objects[] array). ` +
          `Found keys: ${Object.keys(raw).join(', ') || '(none)'}`
        )
      }
      // F9: for sub-object-v1 manifests, validate structure early in Stage 1 so the error is
      // surfaced with a clear "Stage 1 validation" message rather than a raw internal throw
      // from parseMatrix deep inside runObjectCreation.
      if (isMatrix) {
        const { parseMatrix: validateMatrixSeed } = await import('../test-plan/subObjectV1.mjs')
        try {
          validateMatrixSeed(raw)
        } catch (err) {
          throw new Error(`Stage 1: sub-object-v1 seed validation failed: ${err.message}`)
        }
      }
      // Normalize first — if normalization throws, we haven't written the lock
      // file yet, so a retry will re-validate and re-normalize cleanly.
      const normalized = normalizeSeed(raw, updatedTask.run_id || 'UNKNOWN')
      await cp(opts.objectsToCreate, seedTargetPath)
      await writeJson(seedNormalizedPath, normalized)
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:seed', {
        seed_source: opts.objectsToCreate,
        schema: normalized.schema_version || 'legacy',
        strategy_objects_count: (normalized.strategy_objects || []).length,
        standalone_files_count: (normalized.standalone_files || []).length,
        objects_count: (normalized.objects || []).length,
        chapters_count: (normalized.chapters || []).length,
        typed_index: normalized.typed_index,
        warnings: normalized.warnings || [],
      }))
      taskWithSeedInputs = {
        ...updatedTask,
        inputs: { ...(updatedTask.inputs || {}), objects_to_create_seed: 'objects_to_create.seed.json' },
      }
    }
  }
  // --- end seed ingestion ---

  const envData = {
    envs: taskWithSeedInputs.envs || {},
    project: taskWithSeedInputs.run_id,
    headless: taskWithSeedInputs.flags?.headless ?? true,
  }
  await writeJson(join(contextDir, 'environment.json'), envData)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:env', envData))

  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })
  await mkdir(join(opts.runDir, 'test-data'), { recursive: true })
  await seedRunUsageFile(opts.runDir)

  // Begin the strategy-test run that owns knowledge for this qa-browser-test run.
  // Fails hard on error — no subagent prompt is buildable without strategy_test_run_dir.
  const repoRoot = resolveRepoRoot()
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')
  const args = ['begin', task.run_id, '--repo-root', repoRoot, '--json']
  if (process.env.QA_STRATEGY_TEST_RUNS_ROOT) {
    args.push('--runs-root', resolve(process.env.QA_STRATEGY_TEST_RUNS_ROOT))
  }
  const result = spawnSync(process.execPath, [stCli, ...args], { encoding: 'utf8', timeout: 30 * 60 * 1000 })
  if (result.signal === 'SIGTERM') {
    throw new Error(
      `strategy-test-run begin timed out after 30 minutes. The strategy-test-run process is still running.\n` +
      `  Check status manually: ${stCli} ${args.join(' ')}`
    )
  }
  if (result.status !== 0) {
    const errOut = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n')
    throw new Error(`strategy-test-run begin failed: ${errOut}\n  retry: ${stCli} ${args.join(' ')}`)
  }
  let payload
  try { payload = JSON.parse(result.stdout) } catch {
    throw new Error(`strategy-test-run begin returned non-JSON output: ${result.stdout}`)
  }
  if (!payload?.ok || typeof payload.run_dir !== 'string') {
    throw new Error(`strategy-test-run begin payload missing ok/run_dir: ${result.stdout}`)
  }

  // Phase 1c: store the ABSOLUTE run dir plus the checkout it was created in. Storing it
  // repo-root-relative is what stranded BCIN-8194 — resolveRepoRoot() returns the WORKTREE
  // root inside a worktree, so when that worktree was deleted every later stage resolved
  // the same relative path against the main repo, where it had never existed.
  const runWithPath = bindStrategyTestRun(updatedRun, { runDir: payload.run_dir, repoRoot })

  const { task: completedTask, run: completedRun } = await finishStageWithEvent(taskWithSeedInputs, runWithPath, 'init', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}

async function runDependencyClassification(state, opts) {
  const { task, run } = state
  if (task.stages.dependency_classification?.status === 'completed') return state

  // Read spawn events once — used for retry guard and attempt numbering below.
  const dcSpawnCount = (await readEvents(opts.runDir))
    .filter(e => e.kind === 'spawn' && e.stage === 'dependency_classification').length

  // Resume check: if stage is in_progress and the objects manifest exists, mark completed
  if (task.stages.dependency_classification?.status === 'in_progress') {
    // Task 8 (run-dir-sharding, Increment 2 activation): the qa-dep-classifier subagent
    // now writes its raw output to a staging file, never to objects_to_create/ directly
    // (see depClassifierBuilder.mjs). Promote it into the canonical store BEFORE reading —
    // installObjectsManifest is idempotent for an identical re-promotion (e.g. a crash
    // between a prior promotion succeeding and its staging cleanup), so a legitimate
    // resume never needs updateObjectsManifest here; a genuinely conflicting staged
    // aggregate throws and leaves the staging file for diagnosis, same as any other
    // hard failure in this stage.
    const stagingPath = classifierStagingOutputPath(opts.runDir)
    if (existsSync(stagingPath)) {
      await promoteClassifierOutput(opts.runDir, stagingPath)
    }
    const output = await readObjectsManifest(opts.runDir)
    if (output) {
      // Phase 4c (B2 / item 3): pairs with the `spawn` event recorded at dispatch to
      // bracket qa-dep-classifier's real working window — this stage's own start/end
      // span resume-to-resume wall clock and include operator idle by construction
      // (finishStageWithEvent's `end` fires below only once seed preservation is also
      // confirmed). `dcSpawnCount` is this attempt's number: it was computed above from
      // events already on disk, before this invocation appended anything new.
      await appendAgentCompleteEvent(opts.runDir, {
        stage: 'dependency_classification', attempt: dcSpawnCount, timestamp: nowIso(),
      })
      // When a seed was used, verify the subagent kept every seed entry.
      const seedNormalizedPath = join(opts.runDir, 'objects_to_create.seed.normalized.json')
      let seedPreserved = true
      if (existsSync(seedNormalizedPath)) {
        const seed = await readJson(seedNormalizedPath, null)
        try {
          assertSeedEntriesPreserved(seed, output)
        } catch (err) {
          seedPreserved = false
          if (dcSpawnCount >= MAX_SPAWN_ATTEMPTS) {
            const msg = `dependency_classification: ${err.message} after ${dcSpawnCount} spawn attempts`
            await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg, 'Subagent dropped seed entries.'))
            throw new Error(msg)
          }
          await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
            `dependency_classification: ${err.message} on attempt ${dcSpawnCount}`,
            `Re-emitting spawn manifest (attempt ${dcSpawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
          ))
        }
      }
      if (seedPreserved) {
        // Write deterministic audit report sidecar when a seed was used
        if (existsSync(seedNormalizedPath)) {
          const seedForReport = await readJson(seedNormalizedPath, null)
          const report = buildAuditReport(seedForReport, output, task.run_id || 'UNKNOWN')
          if (report) {
            await writeFile(join(opts.runDir, 'objects_audit_report.md'), report, 'utf8')
          }
        }
        const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'dependency_classification', { runDir: opts.runDir })
        return { ...state, task: completedTask, run: completedRun }
      }
      // Seed entries were dropped — fall through to re-emit a fresh spawn manifest.
      // The re-dispatched classifier overwrites the manifest on completion; the resume
      // check above re-validates from scratch on every entry, so leaving the
      // known-bad manifest in place until then is safe (the stage never completes
      // with it — every path through `seedPreserved === false` re-emits below).
    }

    // Output missing after prior spawn — check retry limit
    if (dcSpawnCount >= MAX_SPAWN_ATTEMPTS) {
      const msg = `dependency_classification stage failed after ${dcSpawnCount} spawn attempts. Missing: objects_to_create.json`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `dependency_classification output missing after spawn attempt ${dcSpawnCount}. Missing: objects_to_create.json`,
      `Re-emitting spawn manifest (attempt ${dcSpawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read QA plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)

  // Read the envs structure written in Stage 1 so the classifier knows which roles are configured
  const envInfoForDep = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'dependency_classification' })

  // Task 8: create the staging directory ahead of dispatch so the prompt's "the directory
  // already exists; do not create it" instruction (depClassifierBuilder.mjs) holds true —
  // the classifier only ever writes its output file, never a directory.
  await mkdir(dirname(classifierStagingOutputPath(opts.runDir)), { recursive: true })

  // Build and write spawn manifest
  const prompt = await buildStage2SeedAwarePrompt({
    qaPlanText, issueKey: task.run_id, runDir: opts.runDir,
    strategyTestRunDir, envInfo: envInfoForDep,
  })
  const manifest = buildDepClassifierManifest(opts.runDir, prompt)

  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'dependency_classification:build', {
    scenarioCount: parsedPlan.scenarios?.length || 0,
    promptLength: prompt.length,
  }))

  const manifestPath = join(opts.runDir, 'spawn_manifest_dep_classifier.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'dependency_classification', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'dependency_classification', subagent: 'qa-dep-classifier',
    attempt: dcSpawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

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

// Pure: v2 activates whenever the source plan itself declares at least one Iterates:
// member — independent of whether Stage 2 bindings exist yet (that is a completeness
// question for validateFixtureCoverage to answer, loudly, not a v1/v2 classification
// question to answer silently).
export function isCoverageContractV2(parsedPlan) {
  return (parsedPlan?.scenarios || []).some((s) => (s.iterates || []).length > 0)
}

// I/O: generate + freeze + write coverage_execution_manifest.json for a v2 run.
// Returns the frozen manifest, or null when the run is v1 (no file written). When a
// manifest already exists on disk, returns it verbatim IF a fresh re-derivation from
// current inputs hashes identically (normal resume) — throws otherwise (stale resume,
// see assertManifestNotStale). Throws when Stage 2's fixture coverage is incomplete —
// ADR 0024 decision 3: Stage 3 cannot proceed until every declared Iterates: value has
// an exact fixture binding.
// I/O: Task 7 — the rollout gate for coverage-contract v3 (plan-constraints
// "Execution contract, scheduling, and run accounting"). Reads the rollout
// mode from `env` (default `enforce`), then — for shadow/enforce only — reads the
// run's qa_execution_contract.json sidecar plus the EXACT plan bytes and hands
// both to the pure consumption decision: absent sidecar falls back to legacy;
// a present invalid/digest-mismatched sidecar throws (fail closed). Mode `off`
// never reads the sidecar at all — that is the rollback position, and it never
// deletes artifacts.
export async function resolveExecutionContractForRun(runDir, env = process.env) {
  const mode = resolveRolloutMode(env)
  if (mode === 'off') return { mode, execute: 'legacy', contract: null, reason: 'rollout-off' }
  const contract = await readJson(join(runDir, 'context', 'qa_execution_contract.json'), null)
  const planPath = join(runDir, 'context', 'qa_plan_input.md')
  const planBytes = existsSync(planPath) ? await readFile(planPath) : null
  return consumeExecutionContract({ mode, contract, planBytes })
}

export async function generateCoverageExecutionManifest(runDir, env = process.env) {
  const qaPlanPath = join(runDir, 'context', 'qa_plan_input.md')
  if (!existsSync(qaPlanPath)) return null
  const manifestPath = join(runDir, 'coverage_execution_manifest.json')

  // Task 7 (coverage-contract v3): under `enforce`, the validated sidecar is
  // the SOLE source of the frozen manifest (version 3) — the legacy plan-
  // derived expansion below never runs. Under `shadow`, the v3 manifest is
  // built and persisted as a comparison sidecar while the legacy path keeps
  // owning execution. Under `off` (default — every existing caller), this
  // block is inert and the v1/v2 behavior below is byte-identical.
  const consumption = await resolveExecutionContractForRun(runDir, env)
  if (consumption.contract) {
    const freshV3 = buildV3Manifest(consumption.contract)
    if (consumption.execute === 'v3') {
      const existingV3 = await readJson(manifestPath, null)
      if (existingV3) {
        assertV3ManifestIntegrity(existingV3)
        assertManifestNotStale(existingV3, freshV3)
        return existingV3
      }
      await writeJsonAtomic(manifestPath, freshV3)
      return freshV3
    }
    await writeJsonAtomic(join(runDir, 'coverage_contract_shadow.json'), freshV3)
  }

  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)
  const existing = await readJson(manifestPath, null)

  // ADR 0024 decision 1/12, extended (P1 #374): a v1 classification must be checked
  // against what is already frozen on disk BEFORE returning. Returning null here while a
  // v2 manifest exists silently downgrades the run to v1 — every coverage artifact
  // derived from that manifest stays on disk and in use while no longer matching its
  // source plan. Fail closed instead; only the operator may resolve the contradiction.
  if (!isCoverageContractV2(parsedPlan)) {
    if (existing?.coverage_contract_version === 2) {
      throw new Error(
        'coverage_execution_manifest: source plan downgraded from v2 to v1 while a frozen ' +
        'v2 manifest exists; start a fresh run dir or explicitly regenerate the coverage artifacts'
      )
    }
    return null
  }
  const objectsToCreate = await readObjectsManifest(runDir)

  const coverage = validateFixtureCoverage(parsedPlan, objectsToCreate)
  if (!coverage.ok) {
    throw new Error(
      `coverage_execution_manifest: fixture coverage incomplete before Stage 3 — ` +
      `${coverage.missing.length} missing, ${coverage.dangling.length} dangling declared value(s). ` +
      `Stage 2 must bind every Iterates: value to a fixture before test_plan runs.`
    )
  }

  const envBuildIdentity = await readJson(join(runDir, 'context', 'environment.json'), {})
  const policy = await readJson(join(runDir, 'coverage_policy.json'), {})
  const buildArgs = { parsedPlan, objectsToCreate, envBuildIdentity, policy, contractVersion: 2 }

  // Fix A3 part 1 (Task 6): a resume must re-derive its comparison manifest with
  // whichever builder produced what is ALREADY on disk, not unconditionally with
  // whatever builder is current. `buildManifest` gains `manifest_schema_version: 2`
  // and any future schema-shape change (e.g. Task 7's tagged-union checks) lands
  // there; `buildManifestLegacy` is a frozen-in-time re-export of today's exact
  // output. Every manifest ever frozen before this task carries no
  // `manifest_schema_version` field at all — resolveManifestSchemaVersion resolves
  // that absence to v1 — so it re-derives through buildManifestLegacy forever and
  // never spuriously hash-mismatches just because buildManifest's shape moved on.
  if (existing) {
    const rebuild = resolveManifestSchemaVersion(existing) === 1 ? buildManifestLegacy : buildManifest
    const freshlyDerived = freezeManifest(rebuild(buildArgs))
    assertManifestNotStale(existing, freshlyDerived)
    return existing
  }

  // No existing manifest on disk: this is a brand-new freeze, always through the
  // CURRENT builder — Task 6 adds no path that freezes a new legacy-shaped manifest.
  const frozen = freezeManifest(buildManifest(buildArgs))

  // No check journal exists yet at the Stage-3 boundary (Task 6 owns it) — an empty
  // priorResults input is the correct default for a fresh manifest's first freeze.
  const carried = carryForwardResults(frozen, [])

  // The persisted manifest must contain ONLY the fields freezeManifest sealed into
  // content_hash — carried_results is computed separately and is NOT part of the
  // hashed content, so it must never ride along on the same JSON object (a
  // downstream re-hash of the file would otherwise disagree with content_hash and
  // read as tampering). Carry-forward results live in their own sibling file,
  // written only when there is something to carry. Both writes go through the atomic
  // write-temp-then-rename helper (lib/json-io.mjs) — the rest of the coverage-contract
  // feature (atomicUnitCommit.mjs) already uses it — so a crash/SIGKILL mid-write can
  // never truncate this content-addressed source-of-truth file.
  await writeJsonAtomic(manifestPath, frozen)
  if (carried.length > 0) {
    await writeJsonAtomic(join(runDir, 'carried_results.json'), carried)
  }

  // Fix A1 (Task 2): the instant a NEW manifest freezes, seed task.scenarios with one
  // pending entry per browser execution unit — establishing the projection's identity
  // up front rather than letting it drift in later from whatever test_progress.md
  // happens to parse. A no-op when task.json does not exist yet (never conjures one
  // into existence); a resume (the `existing` branch above) never re-enters this path.
  // materializeAndQuarantine (review follow-up, Task 2 — shared materialize+quarantine
  // I/O helper) is the only place that reads/writes task.json around the freeze. Extras
  // (an id the fresh manifest does not own, e.g. carried over from a prior plan
  // revision) are quarantined rather than silently dropped. No parsed test_progress.md
  // exists yet at freeze time, so no `knownStatuses` is passed here.
  const taskPath = join(runDir, 'task.json')
  const existingTask = await readJson(taskPath, null)
  if (existingTask) {
    const { scenarios: seededScenarios } = await materializeAndQuarantine({
      runDir, manifest: frozen, scenarios: existingTask.scenarios || [],
    })
    await writeJsonAtomic(taskPath, { ...existingTask, scenarios: seededScenarios, updated_at: nowIso() })
  }

  return frozen
}

// Pure: ADR 0024 decision 1/12 — a source/fixture change must create a new manifest
// revision, never silently reuse a stale one. `existingManifest` is what's on disk;
// `freshlyDerivedManifest` is what buildManifest+freezeManifest produce RIGHT NOW from
// the current source plan + Stage-2 bindings + env/policy inputs. A content_hash match
// means nothing has changed since the manifest was frozen — the normal-resume case,
// silent and side-effect-free (the caller returns the existing file untouched). A
// mismatch means the plan/fixtures moved out from under an existing run dir: fail loud
// rather than either reusing the stale manifest (a newly-declared master coordinate
// would get no check) or silently overwriting it (destroys the prior revision's
// content-addressed identity out from under any check journal that still names it).
function assertManifestNotStale(existingManifest, freshlyDerivedManifest) {
  if (existingManifest.content_hash === freshlyDerivedManifest.content_hash) return
  throw new Error(
    `coverage_execution_manifest: stale manifest — the source plan and/or Stage-2 fixture ` +
    `bindings changed since coverage_execution_manifest.json was frozen ` +
    `(on-disk content_hash ${existingManifest.content_hash} != freshly-derived ` +
    `${freshlyDerivedManifest.content_hash}). Refusing to silently reuse the stale manifest ` +
    `or overwrite it in place. Start a fresh run dir for the updated plan, or explicitly ` +
    `regenerate the manifest (delete coverage_execution_manifest.json and carried_results.json, ` +
    `if present, from this run dir) before resuming.`
  )
}

// ── Task 7 — typed-dependency scheduler wiring (ADR 0024 decisions 6-7, plan D6) ────
//
// Pure: project the frozen manifest's raw `dependencies[]` (Task 3, `{from, to, type}`)
// into the enriched per-unit view coverage-contract/scheduler.mjs's isUnitEligible
// expects — one dependency edge per producer targeting `unitId`, each carrying the
// fixture/env-build/contract fields scratchLifecycle.computeScratchFingerprint needs to
// recompute the SAME expected fingerprint an `artifact_ready` event was stamped with.
// `fixtureName` comes from the PRODUCER unit's own manifest checks (an authoring unit's
// checks all share its fixture binding) — never from the consumer's.
function buildDependencyView(manifest, unitId) {
  const deps = (manifest.dependencies || []).filter((d) => d.to === unitId)
  return {
    id: unitId,
    dependencies: deps.map((d) => ({
      ...d,
      fixtureName: (manifest.checks || []).find((c) => c.unit_id === d.from)?.fixture_name ?? null,
      envBuildIdentity: manifest.env_build_identity ?? null,
      contractVersion: manifest.coverage_contract_version ?? null,
    })),
  }
}

// I/O: typed-dependency eligibility for one unit, reading the frozen manifest + events
// log straight off disk. This is the SAME composition runExecution's live `isUnblocked`
// gate below uses — exposed as its own export so it is independently testable against a
// temp run dir (see runStageArtifactReady.test.mjs) without driving the whole execution
// stage. A missing manifest (v1 run) or a unit with no typed dependencies is always
// eligible — isUnitEligible already returns true for an empty dependency list.
export async function isUnitEligibleInRun(runDir, unitId, statusById) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (!manifest) return true
  const events = await readEvents(runDir)
  return isUnitEligible(buildDependencyView(manifest, unitId), statusById, events)
}

// I/O: for each of `unitId`'s manifest checks whose journal history has run out of retry
// budget (isCheckTerminal, with the EXPLICIT MAX_SPAWN_ATTEMPTS cap — never the
// retryClassifier default of Infinity), compute the failure-triggered activation set
// (scheduler.activateAfterFailure) and persist it as a `checks_activated` event. Never
// throws on a missing/empty journal — a v2 unit whose executor has not yet journaled any
// checks simply activates nothing this pass.
async function emitExpansionForTerminalFailures(runDir, manifest, unitId, journal) {
  const unitChecks = (manifest.checks || []).filter((c) => c.unit_id === unitId)
  for (const check of unitChecks) {
    const checkEvents = journal.filter((e) => e.check_id === check.check_id)
    if (!isCheckTerminal({ checkEvents, maxSpawnAttempts: MAX_SPAWN_ATTEMPTS })) continue
    const latestStatus = checkEvents[checkEvents.length - 1].status
    const activated = activateAfterFailure(manifest, { check_id: check.check_id, status: latestStatus })
    if (activated.length === 0) continue
    await appendChecksActivatedEvent(runDir, {
      stage: 'execution', attempt: 1, trigger_check_id: check.check_id,
      activated_check_ids: activated, timestamp: nowIso(),
    })
  }
}

// I/O: is EVERY v2 browser execution unit setup-blocked right now (checkJournal.
// isUnitBlockedBySetup)? Reads each unit's journal directly off disk — deliberately NOT
// scoped to units that already have a result.json this round, because a unit whose
// executor crashed mid-run (journaled a setup fail/blocked event via markCheckCli but
// never reached a final result.json) must still stop being offered further dispatch:
// "a setup failure genuinely blocks sibling checks in the same unit" (Task 6 watch-item —
// previously nothing but a CLI printer read isUnitBlockedBySetup). A v1 unit or a v2 unit
// with no journal yet defaults to an empty journal, i.e. not blocked.
//
// Review finding #1 on Task 4: this used to store a bare boolean per unit (isUnitBlockedBySetup's
// return value directly), so evaluateUnitEligibility's SETUP_BLOCKED reason could only ever
// name the unit, never WHICH check failed. Now resolves the actual blocking journal entry
// (eligibility.mjs's findBlockingSetupCheck — truthiness-equivalent to isUnitBlockedBySetup,
// so this widening changes no dispatch DECISION, only what gets reported) and stores
// `{ blocked: true, check_id, status }` for a blocked unit, `{ blocked: false }` otherwise.
async function computeSetupBlockedUnits(runDir, manifest) {
  const unitIds = (manifest.execution_units || []).filter((u) => u.kind === 'browser').map((u) => u.id)
  const blocked = new Map()
  for (const unitId of unitIds) {
    const journal = await readJson(unitCheckJournalPath(scenarioContainerDir(runDir, unitId)), [])
    const blockingCheck = findBlockingSetupCheck(journal)
    blocked.set(unitId, blockingCheck
      ? { blocked: true, check_id: blockingCheck.check_id, status: blockingCheck.status }
      : { blocked: false })
  }
  return blocked
}

// I/O: the coverage-contract v2 per-unit edge of runExecution's result-processing loop
// (Task 7). Reads this unit's check journal (absent for a v1 unit or a v2 unit the
// executor has not journaled into yet — both default to `[]`, a no-op pass) and:
//   1. emits `artifact_ready` once a PRODUCER unit's save completed (scratchLifecycle.
//      producedArtifact), even when a later value check failed (ADR 0024 decision 7);
//   2. emits `checks_activated` for any check whose retries are exhausted (ADR decision 6).
// Setup-blocking is a SEPARATE, broader pass (computeSetupBlockedUnits) — see there for why.
async function applyV2SchedulerSideEffects({ runDir, manifest, containerDir, unitId, resolvedStatus }) {
  const journal = await readJson(unitCheckJournalPath(containerDir), [])

  const isProducer = (manifest.dependencies || []).some((d) => d.from === unitId)
  if (isProducer && producedArtifact(resolvedStatus)) {
    const fixtureName = (manifest.checks || []).find((c) => c.unit_id === unitId)?.fixture_name ?? null
    const scratchFingerprint = computeScratchFingerprint({
      unitId, fixtureName,
      envBuildIdentity: manifest.env_build_identity ?? null,
      contractVersion: manifest.coverage_contract_version ?? null,
    })
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: unitId, scratch_fingerprint: scratchFingerprint, timestamp: nowIso(),
    })
  }

  await emitExpansionForTerminalFailures(runDir, manifest, unitId, journal)
}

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

async function runTestPlan(state, opts) {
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

// --- Coverage-contract v2: deterministic, non-waivable structural gate (Task 5, ADR
// 0024 decision 10). Reads the frozen manifest (if any) and, when a projection has
// been written, validates it exhaustively via coverageValidator.validateProjection.
// v1 runs have no coverage_execution_manifest.json — `gate` stays null and the
// entire review flow below is byte-for-byte the pre-Task-5 v1 behavior.
//
// Task 15's "layered gate execution order" happens by construction here, not by
// an extra explicit call: readProgressOrNull, for a canonical/sharded run, routes
// through progress-tracking/progressRepository.mjs -> progressStore.mjs's
// validateCanonicalProgress FIRST — full structural/header/manifest-owned-field
// parity against the manifest (repository duplicate/membership failures throw
// their own typed PROGRESS_* errors right there, before this function ever gets
// a `testPlanMd` string back). Only once that has already succeeded does this
// function assemble/parse the text and run the UNCHANGED, independently-rendered
// coverageValidator.validateProjection. `progress` (the full repository read,
// format included) is returned alongside `gate` so callers needing v1-vs-sharded
// routing (routeShardedGateViolation) don't need a second, redundant read.
async function runCoverageGate(runDir) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (!manifest) return { manifest: null, gate: null, qaPlanText: null, progress: null }

  const progress = await readProgressOrNull(runDir)
  if (progress === null) return { manifest, gate: null, qaPlanText: null, progress: null }

  const parsedTestProgress = parseTestProgress(progress.assembledText)

  const qaPlanPath = join(runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = existsSync(qaPlanPath) ? await readFile(qaPlanPath, 'utf8') : ''
  const parsedSourcePlan = parseQaPlan(qaPlanText)

  const gate = validateProjection(manifest, parsedTestProgress, parsedSourcePlan)
  return { manifest, gate, qaPlanText, progress }
}

// A structural violation is never a matter of reviewer taste and is NEVER waivable —
// it always resets test_plan + review so the planner regenerates the projection to
// match the manifest exactly. This is bounded by runTestPlan's own MAX_SPAWN_ATTEMPTS
// guard, not by review_iteration: a mechanical defect must not consume — or be
// forgiven by exhausting — the qualitative rewrite-round budget.
//
// v1 (no manifest) and the TRANSITIONAL shape (a v2 manifest whose progress has not
// yet migrated off the legacy monolith — progressRepository.mjs's documented
// coexistence case) both stay on this WHOLE-DOCUMENT reset path, UNCHANGED by Task
// 15 (see the hard rule: "V1 gate behavior must stay unchanged"). There is no
// per-shard layout to route against for either shape — a legacy monolith has no
// `progress.shards` at all. Only a genuinely canonical/sharded run (progress.format
// === 'sharded', checked by this function's caller, runReview) takes the newer
// routeShardedGateViolation path below.
async function handleGateViolation(state, opts, gate) {
  const { task, run } = state
  const detail = gate.violations.map((v) => `- **${v.kind}**: ${JSON.stringify(v.detail)}`).join('\n')
  const feedback = `## Coverage Gate Violations (non-waivable)

test_progress.md does not exactly match coverage_execution_manifest.json. This is a
structural defect, not a matter of reviewer taste — it can never be waived by any
operator choice. Regenerate the projection so every unit, check, fixture, dependency,
count, and oracle matches the manifest exactly.

${detail}
`
  await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')
  await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
    `coverage gate violation (${gate.violations.length} violation(s))`,
    'Resetting test_plan for regeneration — non-waivable structural defect.',
  ))
  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}

// ── Task 15 (Increment 3, "Route structural gate failures by ownership") ────
//
// Only reached when progress is genuinely canonical/sharded — validateCanonicalProgress
// has ALREADY proven every manifest-owned field and the header valid by this point
// (readProgressOrNull -> progressRepository.readProgress -> progressStore.
// validateCanonicalProgress; a structural/parity defect there throws its own typed
// PROGRESS_* error before this ever runs — "repository duplicate/membership failures
// occur BEFORE coverageValidator runs"). coverageValidator.validateProjection is its
// OWN independent re-derivation on top of that (see coverageValidator.mjs's module
// comment: "a bug in the renderer and a bug in the validator can never silently
// cancel out") — this function is what happens when THAT still finds a violation.
//
// classifyGateViolations (gateRouter.mjs) buckets every violation by ownership:
//   - shardDefects    -> a SCOPED planner rewrite request, persisted the SAME way
//                        shardedReviewStage.mjs's own review-FAIL rewrites are
//                        (appendReviewRewriteRequestedEvent, tagged
//                        `requestedBy: 'gate'`) and picked up by the SAME wave
//                        machine (progressPlanningStage.runProgressPlanningStage,
//                        via runTestPlan's loadPendingRewriteRequests) on the next
//                        test_plan dispatch. The ONLY bucket that may ever consume
//                        PLANNER retry budget.
//
//                        This is what closes the v2 reset<->no-op loop: the OLD
//                        handleGateViolation reset test_plan/review unconditionally
//                        with NO rewriteRequests ever recorded for a sharded run — the
//                        wave machine saw every shard already-promoted (not pristine,
//                        so not in the base wave) and no active rewriteRequests (so
//                        nothing in the rewrite wave either), and completed as a
//                        silent no-op WITHOUT ever dispatching a fix or burning an
//                        attempt. The SAME violation then re-fired on every resume,
//                        forever, with the reset never actually bounded by anything.
//
//                        A SECOND, narrower loop survives that first fix alone: a
//                        planner-UNFIXABLE shard defect (e.g. a check_id the
//                        manifest itself declares twice for one unit — Checks is
//                        manifest-owned/immutable to the planner) still lets the
//                        planner "successfully" promote an edit (Setup text
//                        changes; the defect cannot) — the digest drifts, every
//                        gate re-check looks like a brand-new occurrence, and a
//                        fresh requestId/round would be minted forever, one
//                        planner spawn per cycle, never converging. gateRouter.
//                        mjs's buildShardRewriteRequests closes THIS one too — a
//                        per-shard GATE-round cap (MAX_GATE_ROUNDS_PER_SHARD,
//                        independent of shardedReviewStage.mjs's own review-round
//                        cap — see the origin-marker note below). Once a shard's
//                        `exhausted` entry comes back non-empty, this function
//                        escalates it into the SAME STOP path as
//                        sourceBlockers/internalDefects below — never a 4th
//                        dispatch.
//   - sourceBlockers / internalDefects -> STOP. Neither is fixable by any shard
//                        rewrite (a source blocker lives in the ORIGINAL QA plan
//                        text; an internal defect names no unit at all, or a unit
//                        this progress layout does not recognize — both point at a
//                        bug upstream of the projection, not a planner-fixable prose
//                        defect). Written to gate_block.json and thrown as a typed,
//                        non-retried Error — never auto-retried, mirroring
//                        dispatchShardedReview's `blocked` outcome for a header FAIL.
//                        A shard whose gate-round budget is exhausted (above) STOPs
//                        through this exact same path too.
//
// Origin marker (Task 15 post-review fix, Important 2): a gate-driven rewrite is
// persisted via the SAME `review_rewrite_requested` event kind shardedReviewStage.
// mjs's own review-FAIL rewrites use (progressPlanningStage.mjs's
// persistRewriteRequestEvents is the ONLY path able to re-dispatch an
// already-promoted shard through the wave machine, for either origin) — but every
// event now carries `requested_by: 'gate'`, and unit-commit/rewriteRequestEvents.
// mjs's shared round-counting helpers filter by it. gateRouter.mjs's own
// MAX_GATE_ROUNDS_PER_SHARD cap and shardedReviewStage.mjs's MAX_REVIEW_ROUNDS_PER_SHARD
// cap are therefore fully independent: a gate-driven round never consumes a
// review round, and vice versa (see gateRouter.test.mjs's and
// shardedReviewStage.test.mjs's origin-scoping tests). The PLANNER attempt budget
// (`planner_rewrite_dispatched` events keyed on requestId, MAX_PLANNER_ATTEMPTS)
// was always independent of both and stays so — it is what bounds each
// INDIVIDUAL gate round's own retries; MAX_GATE_ROUNDS_PER_SHARD is what bounds
// the TOTAL NUMBER of gate rounds a shard may ever go through before escalating.
async function routeShardedGateViolation(state, opts, gate, progress) {
  const { task, run } = state
  const runDir = opts.runDir
  const { shardDefects, sourceBlockers, internalDefects } = classifyGateViolations(gate.violations, progress)

  if (sourceBlockers.length > 0 || internalDefects.length > 0) {
    return await stopOnUnroutableGateViolation(runDir, { sourceBlockers, internalDefects })
  }

  const events = await readEvents(runDir)
  const { requests, exhausted } = buildShardRewriteRequests(shardDefects, progress, events)

  if (exhausted.length > 0) {
    return await stopOnUnroutableGateViolation(runDir, { sourceBlockers: [], internalDefects: [], exhaustedShardRounds: exhausted })
  }

  for (const r of requests) {
    if (!r.isNew) continue
    await appendReviewRewriteRequestedEvent(runDir, {
      requestId: r.requestId, shardId: r.shardId, allowedUnitIds: r.allowedUnitIds,
      feedback: r.feedback, reviewRound: r.reviewRound, baseShardSha256: r.baseShardSha256,
      requestedBy: r.requestedBy, timestamp: nowIso(),
    })
  }

  await debugAppend(runDir, formatProblemEntry(nowIso(),
    `coverage gate violation (${gate.violations.length} violation(s)) routed to ${requests.length} shard(s): ${requests.map((r) => r.shardId).join(', ')}`,
    'Scoped rewrite request(s) recorded — the next test_plan wave dispatches ONLY the affected shard(s) and consumes planner retry budget, never a whole-document reset.',
  ))

  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}

// I/O: persist a non-waivable, non-retried STOP for gate violations that name no
// shard able to own the fix (a source blocker: the SOURCE plan itself needs a human
// edit; an internal defect: an unexplained aggregate-only mismatch or a unit this
// progress layout does not recognize — a manifest-freeze/scaffold bug, not a
// planner-fixable prose defect) OR for a shard whose GATE-round budget is exhausted
// (a defect the planner has proven, MAX_GATE_ROUNDS_PER_SHARD times, it cannot fix —
// see routeShardedGateViolation's Critical-1 note). Mirrors dispatchShardedReview's
// `review_block.json` audit-record-then-throw shape for a header FAIL. Never touches
// task/run — nothing is reset, so a re-invocation of this stage hits the identical
// STOP again rather than silently retrying something that can never be fixed by
// another planner pass.
async function stopOnUnroutableGateViolation(runDir, { sourceBlockers, internalDefects, exhaustedShardRounds = [] }) {
  const classification = sourceBlockers.length > 0
    ? 'source_blocker'
    : internalDefects.length > 0
      ? 'internal_defect'
      : 'gate_round_exhausted'
  await writeJson(join(runDir, 'gate_block.json'), {
    classification, sourceBlockers, internalDefects, exhaustedShardRounds, timestamp: nowIso(),
  })
  await debugAppend(runDir, formatProblemEntry(nowIso(),
    `coverage gate violation cannot be routed to any shard (${classification}: ${sourceBlockers.length} source blocker(s), ${internalDefects.length} internal defect(s), ${exhaustedShardRounds.length} shard(s) exhausted their gate-round budget)`,
    'Non-waivable and never auto-retried. Resolve the underlying source plan or manifest/scaffold defect before re-running. See gate_block.json.',
  ))
  throw new Error(
    `gate_blocked: coverage gate violation cannot be fixed by any shard rewrite (${classification}) — ` +
    `${sourceBlockers.length} source blocker(s), ${internalDefects.length} internal defect(s), ` +
    `${exhaustedShardRounds.length} shard(s) exhausted their ${MAX_GATE_ROUNDS_PER_SHARD}-round gate-fix budget. See gate_block.json.`
  )
}

// Emits the review_exhausted operator-choice spawn manifest and waits (via
// spawnSignal, resumed on the next invocation) for review_exhaustion_result.json.
async function promptReviewExhaustion(opts, { task, reviewResult, findings, resultPath }) {
  const manifestPath = join(opts.runDir, 'spawn_manifest_review_exhaustion.json')
  const spawnManifest = {
    type: 'review_exhausted',
    iteration: task.review_iteration ?? 0,
    score: reviewResult?.rawScore ?? null,
    verdict: reviewResult?.verdict ?? 'UNPARSEABLE',
    findings,
    choices: ['retry_batch', 'proceed_at_risk', 'stop'],
    result_file: resultPath,
  }
  await writeJson(manifestPath, spawnManifest)
  await appendSpawnEvent(opts.runDir, {
    stage: 'review', subagent: 'orchestrator', attempt: task.review_iteration ?? 0,
    manifest_path: manifestPath, timestamp: nowIso(),
  })
  throw spawnSignal(manifestPath)
}

// Grants another full 3-round rewrite batch (operator chose "retry_batch").
async function grantReviewExhaustionBatch(state, opts, priorResult) {
  const { task, run } = state
  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  resetTask = { ...resetTask, review_iteration: 0, review_batches_granted: (task.review_batches_granted ?? 0) + 1 }
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:exhaustion_retry_batch', {
    operator: priorResult?.operator ?? 'unknown',
    batchesGranted: resetTask.review_batches_granted,
  }))
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}

// Persists the audited waiver and completes the review stage (operator chose
// "proceed_at_risk"). Only reached when decideReviewExhaustion already confirmed the
// deterministic gate is clean — only qualitative findings are ever waived here.
async function grantReviewExhaustionWaiver(state, opts, { reviewText, findings, manifest, priorResult }) {
  const { task, run } = state
  const waiver = buildWaiverRecord({
    operator: priorResult?.operator,
    findings,
    manifestHash: manifest?.content_hash ?? null,
    reviewHash: hashReviewText(reviewText || ''),
    timestamp: nowIso(),
  })
  await writeJson(join(opts.runDir, 'review_waiver.json'), waiver)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:proceed_at_risk', waiver))
  const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'review', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}

// review_exhausted operator-choice flow (Task 5, ADR 0024 decision 10 / plan D9).
// Mirrors runProgressApprovalStage's file-signal pattern: emit a spawn manifest describing
// the three choices, then read the operator's answer from review_exhaustion_result.json
// on the next resume. decideReviewExhaustion (reviewExhaustion.mjs) is the pure
// decision core — in particular it re-checks `gateOk` itself, so a deterministic
// violation can never be waived here regardless of what the result file claims.
async function handleReviewExhausted(state, opts, { reviewText, reviewResult, manifest, gateOk }) {
  const { task } = state
  const skipConfirm = task.flags?.skip_confirm || process.env.QA_BROWSER_SKIP_CONFIRM === 'true'
  const resultPath = join(opts.runDir, 'review_exhaustion_result.json')
  const priorResult = await readJson(resultPath, null)

  const decision = decideReviewExhaustion({ skipConfirm, gateOk, choice: priorResult?.choice ?? null })
  const findings = extractFailingFindings(reviewResult, buildRubrics())

  if (decision.action === 'prompt') {
    return promptReviewExhaustion(opts, { task, reviewResult, findings, resultPath })
  }

  if (decision.action === 'stop') {
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `review exhausted — stopping (${decision.reason})`,
      'No auto-proceed. Resolve manually (fix the plan, or re-run interactively) before retrying.',
    ))
    throw new Error(`review_exhausted: ${decision.reason}`)
  }

  // Consume the operator's answer. ENOENT is the only benign outcome (already gone on a
  // re-entry); a real failure — EACCES, EBUSY — must propagate. Swallowing it left the
  // answer file on disk to be silently re-consumed on the next resume, with nothing
  // reported anywhere (P1 #374).
  await unlink(resultPath).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })

  return decision.action === 'retry_batch'
    ? grantReviewExhaustionBatch(state, opts, priorResult)
    : grantReviewExhaustionWaiver(state, opts, { reviewText, findings, manifest, priorResult })
}

// Coverage-contract v2 review dispatch (Task 14, Increment 3 — "Add structured
// per-shard qualitative review"): translates runShardedReviewStage's decision
// into the SAME task/run bookkeeping shape every other stage handler owns —
// shardedReviewStage.mjs itself never touches task.stages or resetStage, mirroring
// the split established between runProgressPlanningStage (the state machine) and
// runTestPlan (the caller that owns stage completion).
//   - 'passed'          -> finishStageWithEvent (review stage completes).
//   - 'rewrite_required' -> reset test_plan + review to pending (mirrors the v1
//                           FAIL branch below). No separate persistence needed —
//                           runShardedReviewStage already appended a
//                           `review_rewrite_requested` event for every entry in
//                           result.rewriteRequests before returning; the NEXT
//                           test_plan wave reconstructs them straight from that
//                           event log (loadPendingRewriteRequests, above).
//   - 'blocked'         -> a non-waivable stop. Never resets planner shards, never
//                           retried with identical header content. Task 15 owns any
//                           richer gate-routing/operator-choice flow for this
//                           outcome — Task 14 records the decision
//                           (review_block.json) and throws.
async function dispatchShardedReview(state, opts) {
  const { task, run } = state
  const result = await runShardedReviewStage(state, opts)

  if (result.status === 'passed') {
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'review', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  if (result.status === 'blocked') {
    await writeJson(join(opts.runDir, 'review_block.json'), {
      classification: result.classification, findings: result.findings, timestamp: nowIso(),
    })
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `header/global qualitative review blocked (classification: ${result.classification})`,
      'Non-waivable — never retried with identical header content. Resolve the underlying source data or builder defect before re-running.'))
    throw new Error(`review_blocked: header review failed — classification "${result.classification}". See review_block.json for findings.`)
  }

  // result.status === 'rewrite_required' — events already persisted by
  // runShardedReviewStage; nothing left to write here.
  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}

// Exported for in-process regression coverage of the review loop's failure paths
// (reviewExhaustion.test.mjs), matching the existing runProfileCollection /
// runObjectCreation stage handlers above. STAGE_HANDLERS remains the production caller.
export async function runReview(state, opts) {
  const { task, run } = state
  if (task.stages.review.status === 'completed') return state

  // Enforced v3 is a validated, digest-bound machine contract; Stage 3 did not
  // generate editable planner prose, so the legacy qualitative plan-review loop
  // has no artifact to review. Preserve the explicit user approval stage while
  // completing this inapplicable reviewer stage deterministically.
  const frozenManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (frozenManifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    assertV3ManifestIntegrity(frozenManifest)
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(
      task,
      run,
      'review',
      { runDir: opts.runDir },
    )
    return { ...state, task: completedTask, run: completedRun }
  }

  const iteration = task.review_iteration ?? 0

  // Deterministic, non-waivable structural gate — ALWAYS checked first, on every
  // entry (fresh dispatch or resume), before any qualitative review logic runs.
  // v1 runs (no manifest) are a complete no-op here (gate stays null). `progress`
  // (whenever gate is non-null, progress is too — see runCoverageGate) is reused
  // below instead of a second, redundant readProgress call.
  const { manifest, gate, qaPlanText, progress } = await runCoverageGate(opts.runDir)
  if (gate && !gate.ok) {
    // Task 15: only a genuinely canonical/sharded progress store gets the
    // ownership-routed treatment (scoped shard rewrite, or a typed STOP for a
    // source blocker/internal defect) — v1 (no manifest) and the TRANSITIONAL
    // shape (a v2 manifest whose progress has not yet migrated off the legacy
    // monolith — progressRepository.mjs's documented coexistence case) both stay
    // on the pre-existing whole-document handleGateViolation path, unchanged.
    return progress?.format === 'sharded'
      ? await routeShardedGateViolation(state, opts, gate, progress)
      : await handleGateViolation(state, opts, gate)
  }

  // Coverage-contract v2 (Task 14, Increment 3 — "Add structured per-shard
  // qualitative review"): the ENTIRE per-target dispatch/settle/promote state
  // machine lives in shardedReviewStage.mjs — a narrow call, not a second copy
  // of it here (mirrors runTestPlan's own delegation to runProgressPlanningStage).
  // A manifest alone is not sufficient — progressRepository.mjs's own contract
  // allows a TRANSITIONAL state where a v2 manifest exists but progress is still
  // the legacy monolithic test_progress.md (not yet migrated to the canonical
  // sharded store — reviewExhaustion.test.mjs's fixtures are exactly this shape).
  // Only a genuinely canonical/sharded progress store gets the structured
  // per-shard/header review; everything else (v1, and this transitional shape)
  // falls through untouched to the pre-existing Markdown review loop below.
  if (manifest && progress?.format === 'sharded') {
    return await dispatchShardedReview(state, opts)
  }

  // Read spawn events once — used for retry guard and attempt numbering below.
  const rvSpawnCount = (await readEvents(opts.runDir))
    .filter(e => e.kind === 'spawn' && e.stage === 'review').length

  // Resume check: if stage is in_progress and review output exists, parse and decide
  if (task.stages.review.status === 'in_progress') {
    const reviewPath = legacyReviewResultFile(opts.runDir)
    const reviewExists = await fileExists(reviewPath)
    if (reviewExists) {
      const reviewText = await readFile(reviewPath, 'utf8')
      const reviewResult = parseReviewResult(reviewText)

      if (reviewResult && reviewResult.verdict === 'PASS') {
        const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'review', { runDir: opts.runDir })
        return { ...state, task: completedTask, run: completedRun }
      }

      // Fail-closed fix (Task 5): unparseable reviewer output used to be silently
      // treated as PASS. It is now always an ERROR — subject to the same 3-round
      // retry/exhaustion flow as an ordinary FAIL, never a silent completion.
      if (!reviewResult) {
        console.log(`[review:parse] Could not extract scores from review output. Treating as an ERROR, not PASS.`)
        await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
          'Could not parse review result — treated as an error, not PASS.',
          'Reviewer must return a ```json block with "scores" and "findings".',
        ))
      }

      if (iteration >= 3) {
        return await handleReviewExhausted(state, opts, { reviewText, reviewResult, manifest, gateOk: gate ? gate.ok : true })
      }

      // FAIL (or unparseable) and iterations < 3: write feedback and reset for rewrite
      console.log(reviewResult
        ? `[review] FAIL (score ${reviewResult.rawScore}, iteration ${iteration + 1}/3). Resetting for rewrite.`
        : `[review] Unparseable output (iteration ${iteration + 1}/3). Resetting for rewrite.`)
      const feedback = reviewResult
        ? buildRewriteFeedback(reviewResult)
        : '## Review Feedback (Error: unparseable reviewer output)\n\nYour previous review response could not be parsed. Return a ```json code block containing "scores" (per rubric id) and "findings".'
      await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')

      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:loop', {
        score: reviewResult?.rawScore ?? null,
        verdict: reviewResult?.verdict ?? 'UNPARSEABLE',
        iteration: iteration + 1,
        failingCriteria: reviewResult
          ? Object.entries(reviewResult.scores).filter(([, v]) => v < 7).map(([k]) => k).join(', ')
          : '(unparseable)',
      }))

      // Reset stages for rewrite
      let resetTask = resetStage(task, 'test_plan')
      resetTask = resetStage(resetTask, 'review')
      resetTask = { ...resetTask, review_iteration: iteration + 1 }

      await saveState({ ...state, task: resetTask, run })
      return { ...state, task: resetTask, run }
    }

    // Review output missing after prior spawn — check retry limit
    if (rvSpawnCount >= MAX_SPAWN_ATTEMPTS) {
      const msg = `review stage failed after ${rvSpawnCount} spawn attempts. Missing: review_result.md`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `review output missing after spawn attempt ${rvSpawnCount}. Missing: review_result.md`,
      `Re-emitting spawn manifest (attempt ${rvSpawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read the test plan for review
  const testPlanMd = (await readProgress(opts.runDir)).assembledText

  // Read the objects manifest for review context
  const objectsToCreate = await readObjectsManifest(opts.runDir)

  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'review' })

  const rubrics = buildRubrics()
  const prompt = buildReviewPrompt({
    testPlanText: testPlanMd, rubrics, objectsToCreate, strategyTestRunDir,
    manifest, sourcePlanText: qaPlanText,
  })

  // Debug: review dispatch
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:dispatch', {
    rubricCount: rubrics.length,
    iteration,
    coverageContractV2: !!manifest,
  }))

  const spawnManifest = {
    requests: [{
      openclaw: {
        agentName: 'qa-test-reviewer',
        args: {
          label: 'test-plan-review',
          task: prompt,
          output_file: legacyReviewResultFile(opts.runDir),
          output_format: 'markdown',
        },
      },
    }],
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_review.json')
  await writeJson(manifestPath, spawnManifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'review', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'review', subagent: 'qa-test-reviewer',
    attempt: rvSpawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

// user_plan_approval (Task 16, Increment 3 — "Bind whole-plan user approval to
// an immutable snapshot"): the ENTIRE dispatch/resume/digest-binding/feedback-
// routing state machine lives in pipeline/progressApprovalStage.mjs — a narrow
// call, not a second copy of it here (mirrors runTestPlan's delegation to
// runProgressPlanningStage and runReview's delegation to
// runShardedReviewStage). Wired directly into STAGE_HANDLERS below as
// `user_plan_approval: runProgressApprovalStage`.

// Pure: Stage 3.5's env_info-merge transform — folds each strategy object's
// snapshot-resolved profile (+ per-object creation_profile_overrides) into
// env_info. An entry whose profile name has no match in the snapshot is
// returned unchanged (never invents a profile). Task 8c: this is now handed
// to updateObjectStatus as a real transform (repository-native
// read-transform-write) instead of the previous read-merge-then-raw-overwrite,
// so the SAME merge logic runs whether the store is canonical or (a genuine,
// non-no-op) legacy mutation attempt — see runObjectCreation below for the
// no-op guard that decides whether to call it at all.
function mergeProfilesTransform(snapshot, runDefault) {
  return (current) => ({
    ...current,
    strategy_objects: (current.strategy_objects || []).map((obj) => {
      const profileName = obj.creation_profile || runDefault || 'default'
      const profile = snapshot.profiles[profileName]
      if (!profile) return obj
      const envInfo = mergeProfileWithOverrides(profile, obj.creation_profile_overrides)
      return { ...obj, env_info: envInfo }
    }),
  })
}

export async function runObjectCreation(state, opts) {
  const { task, run } = state
  if (task.stages.object_creation.status === 'completed' || task.stages.object_creation.status === 'skipped') {
    return state
  }

  // Read the objects manifest — if it doesn't exist or is empty, skip
  let objectsToCreate = await readObjectsManifest(opts.runDir)
  if (!objectsToCreate) {
    const { task: updatedTask, run: updatedRun } = await finishStageWithEvent(task, run, 'object_creation', {
      runDir: opts.runDir,
      status: 'skipped',
      skipped_reason: 'objects_to_create.json not found',
    })
    return { ...state, task: updatedTask, run: updatedRun }
  }

  // --- Matrix (sub-object-v1) per-page build path ---
  {
    const { isSubObjectV1, parseMatrix, pageBuildUnits } = await import('../test-plan/subObjectV1.mjs')
    if (isSubObjectV1(objectsToCreate)) {
      const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'object_creation' })
      const model = parseMatrix(objectsToCreate)
      const headless = task.flags?.headless ?? true
      const units = pageBuildUnits(model)
      // F6: zero-object pages are treated as done (objects.length === 0 → no work to do → skip).
      const pageDone = (u) => u.objects.length === 0 || u.objects.every((o) => o.created === true)
      const pendingUnits = units.filter((u) => !pageDone(u))

      if (pendingUnits.length === 0) {
        const anyCreated = units.some((u) => u.objects.some((o) => o.created === true))
        // Handoff completeness guard (see warnIncompleteObjectsAtHandoff). Only on completion.
        // The matrix path returns here before the legacy guard, so the check must run here too —
        // matrix manifests carry off-enum statuses like 'planned' that leak the same way.
        if (anyCreated) warnIncompleteObjectsAtHandoff(objectsToCreate)
        const status = anyCreated ? 'completed' : 'skipped'
        const finishOpts = anyCreated
          ? { runDir: opts.runDir, status }
          : { runDir: opts.runDir, status, skipped_reason: 'No pending pages in matrix objects_to_create.json' }
        const { task: t, run: r } = await finishStageWithEvent(task, run, 'object_creation', finishOpts)
        return { ...state, task: t, run: r }
      }

      const { buildPageBuilderRequest } = await import('../object-provisioning/objectCreatorBuilder.mjs')
      const requests = pendingUnits.map((u, i) => buildPageBuilderRequest(u, model, opts.runDir, i, { strategyTestRunDir, headless }))
      const manifest = {
        orchestrator_preamble: buildPreamble({ runDir: strategyTestRunDir }),
        requests,
        schema: 'sub-object-v1',
        pending_pages: pendingUnits.map((u) => ({ page_id: u.pageId, label: u.label, chapter: u.chapter, object_ids: u.objects.map((o) => o.id) })),
      }
      const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
      assertRequiredEnv(manifest, process.env)
      await writeJson(manifestPath, manifest)
      const { task: t, run: r } = await beginStageWithEvent(task, run, 'object_creation', { runDir: opts.runDir })
      await saveState({ ...state, task: t, run: r })
      throw spawnSignal(manifestPath)
    }
  }
  // --- end matrix path; legacy path continues below ---

  // Stage 3.5 snapshot merge — pre-fill env_info from profile+overrides.
  // Safe no-op if snapshot absent (legacy run or no profiles needed).
  //
  // Task 8c (gap-fix): extractProfilesNeeded synthesizes a 'default' profile
  // for any strategy object lacking creation_profile, so profiles_snapshot.json
  // exists for EVERY run with >=1 strategy object — meaning the old
  // `mergedObjs.length > 0` guard (really just `strategyObjs.length > 0`) fired
  // on every non-matrix run with objects to create, unconditionally calling
  // the raw legacy writer. On a canonical run that wrote a legacy monolith
  // beside the canonical directory, permanently bricking it
  // (OBJECTS_LAYOUT_AMBIGUOUS on every future read) — this blocked EVERY
  // canonical non-matrix run with >=1 object, not merely a latent edge case.
  //
  // Fix: route through updateObjectStatus (repository-native, self-locking —
  // this function holds no commit lock) with a real transform, but only when
  // the merge is a genuine no-op guard first (mirrors reconciler.mjs's
  // needsLegacyStatusUpdate): compute the merge locally and compare — a
  // no-op (nothing resolves to a known profile) never calls updateObjectStatus
  // at all, so an untouched LEGACY run stays readable through this stage. A
  // legacy run that DOES need a real merge still fails closed with
  // OBJECTS_MIGRATION_REQUIRED, exactly per plan-shared-context.md Global
  // Constraints ("Any workflow that would mutate a legacy artifact must
  // require explicit migration"). Missing/OBJECTS_MISSING falls back to the
  // originally-read (unmerged) value — updateObjectStatus already resolves
  // that to null rather than throwing.
  const snapshotPath = join(opts.runDir, 'profiles_snapshot.json')
  if (await fileExists(snapshotPath)) {
    const snapshot = await readJson(snapshotPath, { profiles: {}, default_profile: null })
    const transform = mergeProfilesTransform(snapshot, snapshot.default_profile)
    const merged = transform(objectsToCreate)
    if (JSON.stringify(merged.strategy_objects) !== JSON.stringify(objectsToCreate.strategy_objects)) {
      const updated = await updateObjectStatus(opts.runDir, transform)
      objectsToCreate = updated ?? objectsToCreate
    }
  }

  // BCIN-8194 Phase 3a Step 3: v3 freshness gate + reconcile, before computing pending lists.
  // A v3 run's objects_to_create (Stage 2 / dependency_classification output) must be stamped
  // with the SAME plan revision the frozen manifest was built from (Task 1's
  // source_plan_sha256 stamp vs. the manifest's plan_sha256) — assertObjectsFreshForV3 throws
  // typed OBJECTS_TO_CREATE_STALE, uncaught, when it is not (fail closed: blocks Stage 5
  // entirely rather than dispatching against a plan that moved out from under Stage 2). A
  // v1/v2 manifest (or none — e.g. run pre-dates v3, or is still mid Stage 3) makes both
  // assertObjectsFreshForV3 and reconcileObjectsToCreate no-ops (see v3ObjectReconcile.mjs).
  const frozenManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (frozenManifest?.coverage_contract_version === 3) {
    assertObjectsFreshForV3({ objectsToCreate, manifest: frozenManifest })
    const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
    const qaPlanText = existsSync(qaPlanPath) ? await readFile(qaPlanPath, 'utf8') : ''
    const parsedPlan = parseQaPlan(qaPlanText)
    const reconciled = reconcileObjectsToCreate({ objectsToCreate, manifest: frozenManifest, parsedPlan })
    // Unlike the profiles-merge block above, reconcileObjectsToCreate ALWAYS returns a NEW
    // top-level object for a v3 manifest (it spreads strategy_objects/standalone_files
    // through .map() unconditionally, even when no individual entry's status actually
    // changed) — verified against v3ObjectReconcile.mjs and its tests. A bare `reconciled !==
    // objectsToCreate` would therefore be true on every v3 entry into this stage, forcing an
    // unnecessary commit-lock write on every resume. Compare by value instead, matching the
    // sibling block's own JSON.stringify style.
    if (JSON.stringify(reconciled) !== JSON.stringify(objectsToCreate)) {
      const transform = (current) => reconcileObjectsToCreate({ objectsToCreate: current, manifest: frozenManifest, parsedPlan })
      const updated = await updateObjectStatus(opts.runDir, transform)
      objectsToCreate = updated ?? reconciled
      // Safety net: if every referencing iteration binding's object got marked out_of_scope in
      // this reconcile call, log a diagnostic. This is the "mass-descope" case where the entire
      // iteration_fixture_bindings set becomes unreachable against the plan/manifest crosswalk —
      // worth a human look before trusting the run's Stage 5 outcome as clean (Fix E).
      if (everyReferencedObjectDemoted(objectsToCreate)) {
        await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
          'v3 reconcile marked every fixture-bound object out_of_scope in this run — the entire ' +
          'iteration_fixture_bindings set is unreachable against the current plan/manifest crosswalk.',
          'This is unusual and worth a human look before trusting this run\'s Stage 5 outcome as ' +
          'genuinely clean — verify the plan/manifest are actually in sync (not a reconcile defect) ' +
          'before proceeding.'))
      }
    }
  }

  // Per-object attempt count, from events.jsonl `object_start` events (one per real
  // dispatch — markUnitDispatched/runStageMarkDispatched.mjs) — mirrors the execution
  // stage's scenario-side attemptCount (buildEligibilityInputs, above). Checklist 2 / Task 6
  // (fix A4): a component-scoped retry needs this to gate its own 3-attempt budget, and
  // objectGenerationFor threads a REAL, strictly-increasing generation into each dispatch so
  // the retry's own object_start never collides with a prior attempt's idempotency key
  // (eventsLogger.mjs) — see buildObjectCreatorRequest's `generation` field.
  const objectEvents = await readEvents(opts.runDir)
  const objectAttemptCount = (name) => objectEvents.filter(
    (e) => e.kind === 'object_start' && e.stage === 'object_creation' && e.object_name === name,
  ).length
  const objectGenerationFor = (name) => objectAttemptCount(name) + 1

  // Per-unit rework: status enum is the source of truth. Treat the legacy
  // boolean `created: true` as equivalent to status='created' for backward compat
  // with fixtures and runs that pre-date the manifest status migration.
  const TERMINAL_STATUSES = new Set(['created', 'partial', 'failed', 'out_of_scope'])
  // Checklist 2 / Task 6 (fix A4): a partial/failed entry whose authoritative components[]
  // carries at least one validated 'failed' component is RETRYABLE — up to the same
  // MAX_SPAWN_ATTEMPTS object_start budget scenarios already use — instead of permanently
  // terminal (today's blanket `failed`/`partial` ∈ TERMINAL_STATUSES treatment). A
  // component-less partial/failed entry (no components[] at all — the pre-component-aware
  // shape, or a legacy/adapter entry) stays terminal: the regression pin for every run that
  // predates component-scoped retry. A fully-`created` entry never satisfies
  // hasFailedComponent by construction (deriveStatusFromComponents only derives 'created'
  // when every component is 'ready'), so it is never re-dispatched either.
  const isRetryableComponentFailure = (e) =>
    (e.status === 'partial' || e.status === 'failed')
    && hasFailedComponent(e)
    && objectAttemptCount(e.name) < MAX_SPAWN_ATTEMPTS
  const isPending = (e) => (!TERMINAL_STATUSES.has(e.status) && e.created !== true) || isRetryableComponentFailure(e)
  const standaloneFiles = (objectsToCreate.standalone_files || []).filter(isPending)
  const strategyObjects = (objectsToCreate.strategy_objects || []).filter(isPending)

  if (standaloneFiles.length === 0 && strategyObjects.length === 0) {
    // Distinguish "all items already done" (re-entry → completed) from
    // "nothing was ever pending" (first entry → skipped). The created flag is the signal.
    const allItems = [
      ...(objectsToCreate.standalone_files || []),
      ...(objectsToCreate.strategy_objects || []),
    ]
    const anyCreated = allItems.some(o => o.status === 'created' || o.status === 'partial' || o.status === 'failed' || o.status === 'out_of_scope' || o.created === true)
    if (anyCreated && process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS === '1') {
      const zeroEntries = await collectZeroFindingObjectEntries(opts.runDir, allItems)
      if (zeroEntries.length > 0) {
        const fpManifest = {
          type: 'findings_prompt',
          scope: 'stage_5_objects',
          items: zeroEntries.map(e => ({
            object_name: e.object_name,
            result_path: e.object_result_path ?? null,
            object_result_path: e.object_result_path ?? null,
          })),
        }
        const fpManifestPath = join(opts.runDir, 'spawn_manifest_findings_prompt_objects.json')
        await writeJson(fpManifestPath, fpManifest)
        throw spawnSignal(fpManifestPath)
      }
    }
    // Handoff completeness guard (see warnIncompleteObjectsAtHandoff). Only on completion.
    if (anyCreated) warnIncompleteObjectsAtHandoff(objectsToCreate)

    const status = anyCreated ? 'completed' : 'skipped'
    const finishOpts = anyCreated
      ? { runDir: opts.runDir, status }
      : { runDir: opts.runDir, status, skipped_reason: 'No pending items in objects_to_create.json' }
    const { task: updatedTask, run: updatedRun } = await finishStageWithEvent(task, run, 'object_creation', finishOpts)
    return { ...state, task: updatedTask, run: updatedRun }
  }

  // Build spawn manifest listing pending items for the orchestrator
  // The orchestrator (main Claude session) reads this manifest and handles:
  // 1. AskUserQuestion for approval
  // 2. AskUserQuestion for env_info on each strategy object
  // 3. Spawning qa-standalone-file-creator subagents for files
  // 4. Driving browser directly for strategy objects
  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'object_creation' })
  const standaloneRequests = standaloneFiles.map(
    (f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i, { strategyTestRunDir })
  )
  const objectHeadless = task.flags?.headless ?? true
  const objectRequests = strategyObjects.map(
    (o, i) => buildObjectCreatorRequest(o, opts.runDir, i, {
      strategyTestRunDir, headless: objectHeadless, generation: objectGenerationFor(o.name),
    })
  )

  const orchestratorPreamble = buildPreamble({ runDir: strategyTestRunDir })

  const manifest = {
    orchestrator_preamble: orchestratorPreamble,
    requests: [...standaloneRequests, ...objectRequests],
    // backward-compat legacy fields
    pending_standalone_files: standaloneFiles.map(f => ({
      name: f.name,
      target_path: f.target_path,
      format: f.format,
      creation_spec: f.creation_spec,
      when_to_use: f.when_to_use,
      scenarios: f.scenarios,
    })),
    pending_strategy_objects: strategyObjects.map(o => ({
      name: o.name,
      object_type: o.object_type,
      target_location: o.target_location,
      when_to_use: o.when_to_use,
      creation_steps: o.creation_steps,
      scenarios: o.scenarios,
    })),
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
  assertRequiredEnv(manifest, process.env)
  await writeJson(manifestPath, manifest)

  // Write a standalone-only manifest so usageEstimator can locate standalone prompts
  // by searching the 'spawn_manifest_standalone' prefix (see usageEstimator.mjs).
  if (standaloneRequests.length > 0) {
    const standaloneManifestPath = join(opts.runDir, 'spawn_manifest_standalone_files.json')
    await writeJson(standaloneManifestPath, { requests: standaloneRequests })
  }

  // Per-item tracking is now handled by reconcileFromDisk (per-unit rework):
  // it derives items_total/items_completed/items_pending from objects_to_create.json
  // status fields whenever the orchestrator commits a unit via write-object-meta.
  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'object_creation', { runDir: opts.runDir })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

async function buildFindingsSectionForReport(runDir, entries) {
  const { readdir } = await import('node:fs/promises')
  const rows = []
  // Per-unit rework: prefer scenarios/<id>/meta.json + objects/<name>/meta.json.
  const scenarioDirs = await listUnitDirNames(runDir)
  for (const id of scenarioDirs.sort()) {
    const m = await readJson(unitMetaPath(scenarioContainerDir(runDir, id)), null)
    if (m && typeof m.findings_captured === 'number') {
      rows.push({ item: m.scenario_id ?? id, type: 'scenario', count: m.findings_captured })
    }
  }
  const objectDirs = await readdir(join(runDir, 'objects')).catch(() => [])
  for (const name of objectDirs.sort()) {
    const m = await readJson(join(runDir, 'objects', name, 'meta.json'), null)
    if (m && typeof m.findings_captured === 'number') {
      rows.push({ item: m.object_name ?? name, type: 'object', count: m.findings_captured })
    }
  }
  // Backward-compat: legacy meta files at run-dir root (rare; resume from old runs).
  if (rows.length === 0) {
    for (const f of entries.sort()) {
      if (/^scenario_meta_scenario-\d+\.json$/.test(f)) {
        const m = await readJson(join(runDir, f), null)
        if (m && typeof m.findings_captured === 'number') {
          rows.push({ item: m.scenario_id, type: 'scenario', count: m.findings_captured })
        }
      } else if (/^object_meta_.+\.json$/.test(f)) {
        const m = await readJson(join(runDir, f), null)
        if (m && typeof m.findings_captured === 'number') {
          rows.push({ item: m.object_name, type: 'object', count: m.findings_captured })
        }
      }
    }
  }
  // #8: the CONSOLIDATED findings.jsonl is the authoritative headline; per-unit rows are
  // attribution detail. Sourcing the count from per-unit meta alone reported 0 across every
  // unit while a populated findings.jsonl sat next to the report — a report that contradicts
  // the file beside it. formatFindingsSection reconciles the two and flags any untagged delta.
  const run = await readJson(join(runDir, 'run.json'), null)
  const consolidatedCount = run?.strategy_test_run_dir
    ? await countFindings(run.strategy_test_run_dir)
    : 0
  return formatFindingsSection({ rows, consolidatedCount })
}

async function collectZeroFindingObjectEntries(runDir, allItems) {
  const out = []
  for (const item of allItems) {
    // Per-unit rework: meta lives at objects/<name>/meta.json. Fall back to legacy.
    const newMeta = await readJson(join(runDir, 'objects', item.name, 'meta.json'), null)
    const legacyMeta = newMeta ? null : await readJson(join(runDir, `object_meta_${item.name}.json`), null)
    const meta = newMeta || legacyMeta
    if (!meta) continue
    if (meta.findings_captured === 0 && meta.nothing_durable !== true) {
      const resultPath = meta.result_path
        ? join(runDir, meta.result_path)
        : (meta.object_result_path ?? null)
      out.push({ object_name: item.name, object_result_path: resultPath })
    }
  }
  return out
}

async function hasAnyScenarioResult(runDir) {
  // Per-unit rework: results live at scenarios/<id>/result.json (not at run-dir root).
  const { readdir } = await import('node:fs/promises')
  const dirs = await listUnitDirNames(runDir)
  for (const id of dirs) {
    if (await fileExists(join(runDir, 'scenarios', id, 'result.json'))) return true
  }
  return false
}

async function findJustCompletedZeroFindingsScenario(task, runDir) {
  for (const s of task.scenarios) {
    if (s.status === 'pending' || s.status === 'error') continue
    // Per-unit rework: meta now lives under scenarios/<id>/meta.json. Fall back to legacy
    // scenario_meta_<id>.json for resume compatibility (will be cleaned up when the legacy
    // shim is removed).
    const newMeta = await readJson(unitMetaPath(scenarioContainerDir(runDir, s.id)), null)
    const legacyMeta = newMeta ? null : await readJson(join(runDir, `scenario_meta_${s.id}.json`), null)
    const meta = newMeta || legacyMeta
    if (!meta) continue
    if (meta.findings_captured === 0 && meta.nothing_durable !== true) {
      // Skip if a prompt manifest already exists for this scenario from a prior resume.
      const promptPath = join(runDir, `spawn_manifest_findings_prompt_${s.id}.json`)
      if (existsSync(promptPath)) continue
      return s
    }
  }
  return null
}

// Task 5 (fix A2, part 3): the ONLY blocked reasons this stage ever persists to disk —
// a done unit is not blocked (TERMINAL_STATE), and a scope filter is request-level
// scoping, not run-level state (FILTERED_OUT must never leak into task.json/progress —
// the v0.15.47.2 scoped-resume fallback deliberately continues into a globally-runnable
// pending batch, and marking those units "blocked" would corrupt that fallback). Exported
// so a focused test can pin the exclusion by name without needing a live scenario that
// actually produces a FILTERED_OUT reason (runExecution's own `evaluate` never passes
// `filters` to evaluateUnitEligibility today — scenarioFilter narrows the candidate array
// itself, upstream of selection — so this allowlist is the only thing standing between a
// future filters-wiring change and a corrupted scoped-resume fallback).
//
// OBJECT_COMPONENT_NOT_READY (Task 5, checklist 2, fix A4) joins this set for the SAME
// reason DEPENDENCY_UNMET/SETUP_BLOCKED do: the blocking condition lives in state external
// to this unit (another unit's/object's component verification, same as a producer's pass
// status or a shared setup check) and can change between resumes — a component-scoped
// retry (C2.6) can flip the named component to 'ready' out of band, so this reason must
// re-open (isSchedulingBlocked/hasReopenableBlockedUnit below) rather than stay permanently
// terminal, exactly like the other two.
export const SCHEDULING_BLOCK_CODES = new Set([
  'DEPENDENCY_UNMET', 'SETUP_BLOCKED', 'RETRY_EXHAUSTED', 'OBJECT_COMPONENT_NOT_READY',
])

// Pure: true when `scenario.status === 'blocked'` was written by THIS stage's own
// scheduling gate (a structured `{ code, detail }` status_reason carrying one of the
// three re-entrant codes above) rather than by a real dispatch outcome (a subagent's own
// result.json — see scenario-execution/scenarioStatus.mjs — whose status_reason, when
// present at all, is always a bare string). Distinguishing the two matters because a
// scheduling-blocked unit must re-open the moment its blocking condition clears, while a
// dispatch-blocked unit is genuinely terminal.
export function isSchedulingBlocked(scenario) {
  return scenario.status === 'blocked'
    && scenario.status_reason != null
    && typeof scenario.status_reason === 'object'
    && SCHEDULING_BLOCK_CODES.has(scenario.status_reason.code)
}

// Pure: the status `evaluateUnitEligibility` should see for scheduling purposes.
// Re-entry (controller resolution #4): a scheduling-blocked unit is NOT terminal — it
// reports back into 'pending' here so the very same eligibility check that blocked it
// last time re-runs against current conditions. A RETRY_EXHAUSTED unit reopens the same
// way, but attemptCount (sourced from events.jsonl, never from this status) still holds
// it at the cap, so it is re-evaluated and re-blocked with the identical reason rather
// than ever actually redispatching (controller resolution #5).
export function statusForScheduling(scenario) {
  return isSchedulingBlocked(scenario) ? 'pending' : scenario.status
}

// Pure: is an objects-manifest entry ready, for the progress-header prerequisites table
// (Task 5, checklist 2, fix A4)? When the entry carries authoritative `components[]` (a
// non-empty array), the DERIVED status (componentReadiness.mjs's deriveStatusFromComponents
// — never the cached `entry.status`/`entry.created`) decides: 'created' is ready, anything
// else ('partial', 'failed') is not, regardless of what the advisory fields still claim.
// A legacy entry with no components array at all falls back to the pre-existing advisory
// check unchanged — the regression pin for every run that predates component-aware results.
export function isObjectEntryReady(entry) {
  if (Array.isArray(entry?.components) && entry.components.length > 0) {
    return deriveStatusFromComponents(entry.components) === 'created'
  }
  return entry?.status === 'created' || !!entry?.created
}

// Same marker parseTestProgress.mjs's isV2Document / progressStore.mjs's
// refuseLegacyMutation key on — duplicated (not imported) by the same convention those
// modules already use: this detector is deliberately private, each module re-derives it
// locally rather than sharing an import.
const V2_MONOLITH_MARKER_RE = /coverage_contract_version:\s*2\b/

// I/O: persist WHY each still-pending unit didn't run before the execution stage
// completes with none selected — task.scenarios always; the v2 progress store too,
// whichever shape it is currently in. A canonical (sharded) store mutates through the
// single-writer runtime-actor path (mutateProgressUnit). A v2 run still on the legacy
// monolith (review finding #2 — this used to be a silent skip, letting test_progress.md
// diverge from task.json forever for exactly these runs) reuses the SAME patch mechanism
// production reconcile already uses for this shape (progressReconcileV2.mjs's
// reconcileV2Monolith/applyProjectionToMonolith): progressMdWriter.mjs's whole-file
// updateScenarioStatus, never mutateProgressUnit — mutateProgressUnit explicitly REFUSES
// to touch a legacy v2 monolith (PROGRESS_MIGRATION_REQUIRED, progressStore.mjs's
// refuseLegacyMutation) because the sharded store's single-writer contract does not
// apply to it. v1 runs (coverageManifest null) update task.json only — v1's monolithic
// progress doc has no per-unit status machinery for this, so it stays untouched, exactly
// like every other v1 write in this stage. A v2 run with no progress artifact at all yet
// (LEGACY_RESUME_NO_TEST_PROGRESS) also skips the progress write — there is nothing to
// mutate. Exported for the same reason as SCHEDULING_BLOCK_CODES above — a focused test
// on the allowlist itself, independent of driving a whole execution stage through a live
// scenario shaped to trigger it.
export async function persistBlockedReasons({ task, runDir, blocked, coverageManifest }) {
  const persistable = [...blocked.entries()].filter(([, reason]) => SCHEDULING_BLOCK_CODES.has(reason?.code))
  if (persistable.length === 0) return task

  const updatedTask = persistable.reduce(
    (acc, [unitId, reason]) => updateScenarioStatus(
      acc, unitId, 'blocked', { status_reason: reason },
      coverageManifest ? { manifest: coverageManifest } : {},
    ),
    task,
  )

  if (coverageManifest) {
    const progress = await readProgressOrNull(runDir)
    if (progress?.format === 'sharded') {
      const { updateUnitStatus } = await import('../progress-tracking/progressMdWriter.mjs')
      const { mutateProgressUnit } = await import('../progress-tracking/progressStore.mjs')
      for (const [unitId, reason] of persistable) {
        await mutateProgressUnit(runDir, unitId, 'runtime', (block) =>
          updateUnitStatus(block, 'blocked', JSON.stringify(reason)))
      }
    } else if (progress?.assembledText && V2_MONOLITH_MARKER_RE.test(progress.assembledText)) {
      const { updateScenarioStatus: patchMonolithStatus, UNIT_STATUS_LABEL } = await import('../progress-tracking/progressMdWriter.mjs')
      const { statusText } = await import('../progress-tracking/progressGroundTruth.mjs')
      const patchedMd = persistable.reduce(
        (md, [unitId, reason]) => patchMonolithStatus(md, unitId, statusText(UNIT_STATUS_LABEL.blocked, JSON.stringify(reason))),
        progress.assembledText,
      )
      await writeLegacyProgress(runDir, patchedMd)
    }
  }

  return updatedTask
}

// F1: matrix (sub-object-v1) runs enforce the chapter-ascending gate (spec §6, Phase D2);
// legacy runs gate on depends_on. Parse the matrix model once; both selection paths reuse it.
//
// Setup-blocking closes the OTHER Task 6 watch-item: a unit whose shared setup check
// journaled fail/blocked stops being offered further dispatch for its remaining checks,
// exactly like isUnitBlockedBySetup documents. computeSetupBlockedUnits reads every v2
// unit's journal directly (not just ones with a result.json this round), so a
// crashed-mid-run unit is caught too.
//
// Fix A2 (Task 4): serial and parallel share ONE eligibility predicate
// (coverage-contract/eligibility.mjs) instead of parallel gating on typed dependencies /
// setup-block / matrix chapter-gate while serial's bare `.find()` skipped all of it.
// Each selection mode only differs in how its `dependencyView` is projected — the
// pending/error, retry-cap, setup-block, and dependency checks themselves are evaluated
// identically for every candidate, serial or parallel.
//
// Task 7 (coverage-contract v2): a v2 run (coverageManifest present) ALWAYS uses typed-
// dependency eligibility instead of the legacy `depends_on`-pass-only gate — never only
// when `dependencies` happens to be non-empty. A v2 unit's own `depends_on` field (as
// parsed from test_progress.md's `**Depends on:**` line) is a descriptive STRING, not
// the array `.every()` expects; falling through to the legacy branch for a v2 unit with
// zero typed edges would crash on `.every is not a function`, not just under-gate.
// `isUnitEligible` already treats "no dependencies target this unit" as eligible, so
// this is a strict superset of the old behavior for v2, and byte-identical for v1
// (coverageManifest is null on every v1 run — no manifest file is ever generated).
//
// Matrix mode folds its chapter-gate boolean into a synthetic single-edge
// dependencyView so it flows through the SAME isUnitEligible/requires_pass composition
// as v1/v2 — a "producer" id that never appears in statusById is never satisfied. v1's
// `depends_on` array maps onto the identical requires_pass semantics scheduler.mjs
// already owns for typed dependencies — no logic duplication either way.
//
// Task 5 (fix A2, part 3): a unit this stage itself marked 'blocked' as a scheduling
// snapshot (see statusForScheduling) reports back as 'pending' here so it is
// re-evaluated fresh every resume instead of reading as permanently TERMINAL_STATE.
//
// Review finding #1 (blocked re-entry is inert in production): extracted so the
// resume-reopen probe (hasReopenableBlockedUnit, below) and the real selection flow
// inside runExecution share the IDENTICAL `evaluate` function — a hand-duplicated peek
// could drift from real dispatch and either never reopen (probe stricter than reality)
// or reopen every call without ever actually redispatching (probe looser than reality).
// Sharing one implementation makes that impossible by construction.
// Exported (Task 6, checklist 3, A5/A8): prep-batch (prepBatch.mjs) reuses this SAME
// construction — the one place events/statusById/dependencyViewFor/setup-block journal
// reads/evaluate get built — so its selection can never drift from runExecution's own.
// "REUSE it, never re-derive eligibility."
export async function buildEligibilityInputs({ task, runDir, coverageManifest }) {
  // Per-scenario attempt count comes from events.jsonl scenario_start events (one per dispatch).
  const eventsForRetry = await readEvents(runDir)
  const attemptCount = (id) => eventsForRetry.filter(
    (e) => e.kind === 'scenario_start' && e.stage === 'execution' && e.scenario_id === id,
  ).length
  // #374: the authoritative dispatch generation = prior REAL dispatches + 1. Attempts are
  // recorded by `mark-scenario-dispatched` (runStageMarkDispatched.mjs), the sole writer of
  // scenario_start. Emitting a manifest is NOT a dispatch and must never charge the budget —
  // it used to, so rebuilding a manifest could exhaust MAX_SPAWN_ATTEMPTS without the
  // scenario ever having run. Computed once here and threaded through the manifest builders.
  const generationFor = (id) => attemptCount(id) + 1
  const statusById = new Map((task.scenarios || []).map((s) => [s.id, statusForScheduling(s)]))
  const passedSet = new Set((task.scenarios || []).filter((s) => s.status === 'pass').map((s) => s.id))

  const objectsManifestForGate = await readObjectsManifest(runDir)
  // Task 5 (checklist 2, fix A4): id/name -> entry lookup for the object-component gate —
  // built once here (same manifest read every other gate in this function already uses),
  // never re-read per-candidate. `execution_units` (schema-2 only) is where a frozen
  // manifest MAY carry a per-unit `requires_object_components` passthrough (manifestBuilder.
  // mjs's own generation is untouched by this task); v1/matrix runs have no execution_units
  // at all, so `executionUnitsById` is simply empty and resolveRequirements falls through to
  // the scenario's own field (or `[]`, leaving the gate inert).
  const objectEntries = buildObjectEntryLookup(objectsManifestForGate)
  const executionUnitsById = new Map((coverageManifest?.execution_units || []).map((u) => [u.id, u]))
  let matrixModel = null
  let isScenarioUnblockedFn = null
  let matrixScenarios = null
  if (objectsManifestForGate) {
    const { isSubObjectV1, parseMatrix, scenariosFromMatrix, isScenarioUnblocked } = await import('../test-plan/subObjectV1.mjs')
    if (isSubObjectV1(objectsManifestForGate)) {
      matrixModel = parseMatrix(objectsManifestForGate)
      matrixScenarios = scenariosFromMatrix(matrixModel)
      isScenarioUnblockedFn = isScenarioUnblocked
    }
  }

  const setupBlockedByUnit = coverageManifest ? await computeSetupBlockedUnits(runDir, coverageManifest) : new Map()

  const dependencyViewFor = (s) => {
    if (matrixModel) {
      const unblocked = isScenarioUnblockedFn(s, passedSet, matrixModel, matrixScenarios)
      // Sentinel producer id — NEVER a real unit id, by construction of both id grammars
      // in this codebase (v2: `<source>--<surface>--<mode>`; matrix: `c<chapter>p<page>-
      // <op>`, scenariosFromMatrix above). It exists only so the chapter-gate boolean can
      // flow through the same requires_pass/isUnitEligible composition as v1/v2 edges: a
      // producer id absent from statusById is never "passed". Must never collide with a
      // real unit-id grammar — do not reuse this literal string elsewhere.
      return { id: s.id, dependencies: unblocked ? [] : [{ from: 'matrix-chapter-gate', to: s.id, type: 'requires_pass' }] }
    }
    if (coverageManifest) return buildDependencyView(coverageManifest, s.id)
    return { id: s.id, dependencies: (s.depends_on || []).map((dep) => ({ from: dep, to: s.id, type: 'requires_pass' })) }
  }

  // Review finding #1 on Task 4: `setupBlockedByUnit` now maps to `{ blocked, check_id?,
  // status? }` (see computeSetupBlockedUnits) rather than a bare boolean — pass the whole
  // blocking-entry object through when blocked so evaluateUnitEligibility's SETUP_BLOCKED
  // reason can name the failing check, or `null` (falsy) otherwise/for v1.
  const evaluate = (s) => {
    const setupBlockEntry = coverageManifest ? setupBlockedByUnit.get(s.id) : null
    // Task 5 (checklist 2, fix A4): manifest wins over the scenario's own field when both
    // are present (resolveRequirements) — see the comment on executionUnitsById above.
    const requiresObjectComponents = resolveRequirements(s, executionUnitsById.get(s.id))
    return evaluateUnitEligibility({
      scenario: s,
      dependencyView: dependencyViewFor(s),
      statusById,
      events: eventsForRetry,
      setupBlocked: setupBlockEntry?.blocked ? setupBlockEntry : null,
      maxSpawnAttempts: MAX_SPAWN_ATTEMPTS,
      attemptCount: attemptCount(s.id),
      requiresObjectComponents,
      objectEntries,
    })
  }

  return { eventsForRetry, attemptCount, generationFor, statusById, evaluate }
}

// Review finding #1: a unit persisted 'blocked' with DEPENDENCY_UNMET/SETUP_BLOCKED must
// be able to redispatch via a real CLI invocation once its blocking condition clears —
// before this fix nothing ever reopened the execution stage once selectEligibleUnits
// found nothing eligible, so a blocked unit could only ever redispatch in a test that
// manually reset task.stages.execution.status (the resume tests this fix updates used to
// do exactly that). RETRY_EXHAUSTED never reopens here (the attempt cap is a hard stop,
// controller resolution #5 — attemptCount is sourced from events.jsonl, never from this
// status, so even a re-check would just re-block identically; excluding it up front
// avoids the wasted re-evaluation and never gives a caller the impression this stage
// would redispatch a retry-exhausted unit). Returns false — no I/O beyond the two
// manifest reads below — the instant there is nothing scheduling-blocked-and-reopenable
// to even consider, so the ordinary "already completed, nothing blocked" resume call
// remains a true no-op: task.json (and every other artifact) untouched, same as before
// this fix.
async function hasReopenableBlockedUnit({ task, runDir }) {
  const reopenCandidates = (task.scenarios || []).filter((s) =>
    isSchedulingBlocked(s) && s.status_reason.code !== 'RETRY_EXHAUSTED')
  if (reopenCandidates.length === 0) return false
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const { evaluate } = await buildEligibilityInputs({ task, runDir, coverageManifest })
  return reopenCandidates.some((s) => evaluate(s).eligible)
}

// Task 6 (checklist 3, A5/A8): the ONE shared prompt/scratch/lane assembly path — extracted
// from runExecution's inline `buildEntry` + lane-assignment block so the execution stage AND
// prep-batch (prepBatch.mjs) build requests for already-`selected` (selectEligibleUnits)
// units identically. Everything upstream of `selected` (progress reconciliation, task/
// manifest materialization, the eligibility gate itself) stays each caller's own concern —
// buildEligibilityInputs (above) is the shared piece for THAT half; this is the shared piece
// for prompt/scratch/lane.
//
// Generation-defaulting rule (unifies the C3.3 review finding): buildScenarioManifest
// normalizes a caller-supplied generation via `generation ?? 1` before deriving any path from
// it. This function's own `buildEntry` now applies the IDENTICAL `?? 1` before calling
// attemptScratchDir, so a caller whose `generationFor` ever yields undefined/null degrades to
// generation 1 (matching what the eventual manifest builder would stamp) instead of
// attemptScratchDir's assertGeneration throwing. Every REAL caller today (buildEligibilityInputs's
// generationFor = attemptCount(id) + 1) already guarantees a defined positive integer, so this
// default never actually fires for runExecution or prepBatch — it only forecloses the gap for
// whichever caller arrives next without that guarantee.
//
// `parallel` decides lane-session assignment ONLY (round-robin across `laneSessions` via
// assignLanes) — it is the caller's own "batch vs single" decision (runExecution's outer
// `laneCount > 1` branch), not re-derived here. `laneSessions` must already be sized to the
// lane count this round actually uses (laneSessionNames(runDir, effectiveLanes)); empty/
// ignored when `parallel` is false. Every entry's scratch dir is created (mkdir -p) before
// this function returns — the ONE place serial, parallel, and prep-batch agree a dispatched
// unit's scratch container exists before any prompt referencing it is handed out.
export async function buildExecutionRequests({ run }, opts) {
  const {
    runDir, envInfo, invariantsDoc, briefingText, selected, generationFor, parallel, laneSessions = [],
  } = opts
  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) {
    throw new Error('buildExecutionRequests: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  }

  const buildEntry = (scenario, rawGeneration, laneSession) => {
    const generation = rawGeneration ?? 1
    const promptOpts = derivePhase2PromptOpts({
      scenario, strategyTestRunDir, invariants: invariantsDoc,
      preflight: run.preflight, capture: run.capture,
    })
    const scratchDir = attemptScratchDir(runDir, 'scenario', scenario.id, generation)
    const prompt = buildScenarioPrompt(scenario, envInfo, '', envInfo.headless, runDir, {
      ...promptOpts, generation, scratchDir, briefingText,
    })
    return { scenario, prompt, promptOpts, generation, laneSession, scratchDir }
  }

  const assignments = parallel ? assignLanes(selected.map((s) => s.id), laneSessions.length) : []
  const entries = selected.map((scenario, i) => {
    const laneSession = parallel ? laneSessions[assignments[i].lane - 1] : undefined
    return buildEntry(scenario, generationFor(scenario.id), laneSession)
  })
  await Promise.all(entries.map((e) => mkdir(e.scratchDir, { recursive: true })))
  return { entries }
}

function v3DispatchEntries(selected, envInfo, run, opts, events) {
  const attemptCount = (id) => events.filter(
    (event) => event.kind === 'scenario_start' && event.stage === 'execution' && event.scenario_id === id,
  ).length
  return selected.map((scenario) => {
    const generation = attemptCount(scenario.id) + 1
    const prompt = buildScenarioPrompt(
      scenario,
      envInfo,
      '',
      envInfo.headless,
      opts.runDir,
      { strategyTestRunDir: run.strategy_test_run_dir, generation },
    )
    return { scenario, prompt, generation }
  })
}

async function emitV3ExecutionManifest(state, opts, task, run, selected, envInfo, events) {
  const laneCount = resolveLaneCount(process.env)
  const entries = v3DispatchEntries(selected.slice(0, laneCount), envInfo, run, opts, events)
  const parallel = entries.length > 1
  const laneSessions = parallel ? laneSessionNames(opts.runDir, entries.length) : null
  const manifest = parallel
    ? buildScenarioBatchManifest(opts.runDir, entries.map((entry, index) => ({
      ...entry,
      laneSession: laneSessions[index],
    })), { laneCount: entries.length, laneSessions })
    : buildScenarioManifest(opts.runDir, entries[0].scenario, entries[0].prompt, { generation: entries[0].generation })
  const manifestPath = parallel
    ? join(opts.runDir, 'spawn_manifest_exec_batch.json')
    : join(opts.runDir, `spawn_manifest_exec_${entries[0].scenario.id}.json`)
  assertRequiredEnv(manifest, process.env)
  await writeJson(manifestPath, manifest)
  await saveState({ ...state, task, run })
  throw spawnSignal(manifestPath)
}

function assertV3RolloutMode(env = process.env) {
  const mode = resolveRolloutMode(env)
  if (mode !== 'enforce') {
    throw new Error(
      `coverage-contract v3 run cannot continue while rollout mode is "${mode}"; ` +
      'the rollback is active, so start a fresh run to rebuild legacy execution artifacts'
    )
  }
}

async function runV3Execution(state, opts, frozenManifest) {
  const { run } = state
  let runtime = await loadV3Runtime(opts.runDir, frozenManifest)
  runtime = await ingestV3Results(opts.runDir, runtime)
  const scenarios = syncV3TaskScenarios(state.task.scenarios, runtime)
  const updatedTask = { ...state.task, scenarios }
  const { task: stagedTask, run: stagedRun } = await beginStageWithEvent(updatedTask, run, 'execution', { runDir: opts.runDir })
  if (runtime.document.paused) throw new Error('coverage-contract v3 execution is paused by an auth/environment/build-health failure')

  const events = await readEvents(opts.runDir)
  const attemptCount = (id) => events.filter(
    (event) => event.kind === 'scenario_start' && event.stage === 'execution' && event.scenario_id === id,
  ).length
  const filteredRunnable = runnableV3Scenarios(scenarios, runtime)
    .filter((scenario) => !opts.scenarioFilter || opts.scenarioFilter.includes(scenario.id))
  const exhausted = filteredRunnable.filter((scenario) => attemptCount(scenario.id) >= MAX_SPAWN_ATTEMPTS)
  const runnable = stateCompatibleV3Scenarios(
    filteredRunnable.filter((scenario) => attemptCount(scenario.id) < MAX_SPAWN_ATTEMPTS),
    runtime,
  )
  if (runnable.length > 0) {
    await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'execution' })
    const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})
    return emitV3ExecutionManifest(state, opts, stagedTask, stagedRun, runnable, envInfo, events)
  }
  if (exhausted.length > 0) {
    throw new Error(
      `coverage-contract v3 unit "${exhausted[0].id}" produced no terminal result after ` +
      `${MAX_SPAWN_ATTEMPTS} spawn attempts; retry cap reached`
    )
  }

  // Phase 2a: an explicitly recorded, attributed waiver (coverage_v3_gate_waiver.json,
  // written only by the `waive-gate` verb) may excuse a gate the run cannot satisfy —
  // BCIN-8194's 4 P1 fixture blocks were irreducible because no Android client exists on
  // the host. Absent file => no waiver => byte-identical to the pre-waiver behavior.
  const gateWaiver = await readGateWaiver(opts.runDir)
  const completion = v3Completion(runtime, gateWaiver)
  if (completion.aggregate.counts.manual_required > 0) {
    throw new Error('coverage-contract v3 has unresolved manual_required units; record the manual gate result before completion')
  }
  if (!completion.aggregate.complete) {
    throw new Error('coverage-contract v3 has non-terminal units but none are runnable; inspect dependency and journal state')
  }
  if (!completion.gates.ok) {
    throw new Error(`coverage-contract v3 run-accounting gates failed: ${completion.gates.failures.join('; ')}`)
  }
  const appliedWaivers = appliedGateWaivers(gateWaiver, completion.gates)
  for (const waiver of appliedWaivers) {
    console.log(`[execution] GATE WAIVED: ${waiver.gate} — ${waiver.reason} (approved by ${waiver.approved_by})`)
  }
  const attemptsByProbe = await collectV3FeedbackAttempts(opts.runDir, runtime.view)
  await writeFeedbackResults(opts.runDir, buildFeedbackResults({ contract: frozenManifest, attemptsByProbe }))
  await writeJsonAtomic(join(opts.runDir, 'coverage_v3_metrics.json'), {
    ...completion.metrics, gate_waivers: appliedWaivers,
  })
  const { task: completedTask, run: completedRun } = await finishStageWithEvent(stagedTask, stagedRun, 'execution', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}

async function runExecution(state, opts) {
  const { task, run } = state
  if (task.stages.execution.status === 'completed') {
    // Review finding #1: re-evaluate ONLY the units this stage itself scheduling-blocked
    // (DEPENDENCY_UNMET/SETUP_BLOCKED — never RETRY_EXHAUSTED) against CURRENT deps/setup
    // state before accepting the stage as permanently done. If at least one is eligible
    // now, fall through into the exact same resume path an 'in_progress' execution stage
    // already takes below — beginStageWithEvent further down reopens the stage as part of
    // its normal bookkeeping, and the real selection re-checks every candidate for real
    // (this probe only decides whether to bother at all). Otherwise: no reopen, no loop,
    // idempotent — return exactly as before this fix.
    if (!(await hasReopenableBlockedUnit({ task, runDir: opts.runDir }))) return state
  }

  // `.catch(() => null)` normalizes a corrupt/unparseable manifest to "absent" for this
  // v3-detection read, exactly as the fix-A2 v2 guard a few lines below already does.
  // readJson's `null` default only covers ENOENT — a truncated/hand-mangled file still
  // raises a raw JSON.parse SyntaxError. Leaving that unguarded here would let it escape
  // AHEAD of the typed V2_MANIFEST_REQUIRED decision this stage owns for exactly that
  // shape (see unit-commit/reconciler.mjs, which explicitly defers the corrupt case to
  // runExecution). Unreadable bytes are not a v3 manifest, so failing to detect v3 and
  // falling through to the v2 guard is the correct, fail-closed reading.
  const frozenCoverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
  if (frozenCoverageManifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    return runV3Execution(state, opts, frozenCoverageManifest)
  }

  const progressBeforeReconcile = await readProgressTextOrNull(opts.runDir)

  // Fix A2 (Task 3): fail closed BEFORE any v2 mutation — reconcileProgress
  // (the very next line) is itself a write, and everything after it builds
  // task.json off what it wrote. A v2 identity signal (the coverage_contract_
  // version: 2 marker, or a v2-shaped scenario id already tracked in
  // task.json) without a readable frozen coverage_execution_manifest.json
  // used to fall through to the legacy `depends_on`-array eligibility arm
  // below and crash with `TypeError: .every is not a function` (a v2 unit's
  // depends_on is a descriptive STRING, parsed from the **Depends on:** line,
  // not the array `.every()` expects) — or silently mis-track a v2 run as v1.
  // No-op for every true-v1 run (hasV2Signal is false: no marker, no v2-shaped
  // id anywhere) WITHOUT reading the manifest file at all, so v1 dispatch
  // stays byte-identical and adds no new I/O.
  const scenarioIdsForV2Guard = (task.scenarios || []).map((s) => s.id)
  if (hasV2Signal({ progressText: progressBeforeReconcile, scenarioIds: scenarioIdsForV2Guard })) {
    const manifestForV2Guard = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    assertV2ManifestPresence({
      progressText: progressBeforeReconcile,
      scenarioIds: scenarioIdsForV2Guard,
      manifest: manifestForV2Guard,
      hint: `runDir=${opts.runDir}`,
    })
  }

  if (progressBeforeReconcile !== null) {
    const { reconcileProgress } = await import('../progress-tracking/progressReconciler.mjs')
    await reconcileProgress(opts.runDir)
  }
  const testProgressText = await readProgressTextOrNull(opts.runDir)
  const hasProgress = testProgressText !== null
  const hasStructuredScenarios = /(?:^|\n)## Scenarios\s*(?:\n|$)/.test(testProgressText || '')
  const hasResultFiles = await hasAnyScenarioResult(opts.runDir)

  // Task 7 / Fix A1 (Task 2): the frozen manifest, when present, drives typed-dependency
  // eligibility + artifact-ready emission + failure-triggered expansion below, AND (Task 2)
  // the v2 manifest-driven materialization of the rebuilt scenarios array just below.
  // `null` for every v1 run (no coverage_execution_manifest.json) — every v2 branch this
  // introduces is gated behind `coverageManifest` being truthy, so v1 dispatch is
  // byte-for-byte unchanged. Read once, up-front, so both use sites see the same value.
  const coverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)

  if (!hasProgress) {
    if (task.scenarios.length === 0 && !hasResultFiles) {
      throw new Error(
        'test_progress.md is missing — Stage 3 (qa-test-planner) must complete before Stage 6 can dispatch scenarios.',
      )
    }
    console.error('LEGACY_RESUME_NO_TEST_PROGRESS\n  Continuing from task.json scenario state. New scenarios cannot be added.')
  }

  let scenarios
  let updatedTask = task
  if (hasProgress) {
    const parsed = parseTestProgress(testProgressText)
    // Workstream A (#1): a v2 unit carries `checks`/`setup_steps`, never `steps` (only
    // the v1 branch sets `steps`, and it never sets `checks`/`setup_steps`). The shared
    // partition treats a unit as executable if it carries steps (v1), checks (v2) OR
    // setup_steps (v2 setup-only) — the last term closes the silent-drop where a
    // setup-only v2 unit (steps=[] & checks=[]) fell out of dispatch. v1 documents are
    // byte-identical. Any non-skipped unit with none of the three lands in `empty` and
    // is announced loudly below, so a silent "execution complete" can never recur.
    const { executable, empty: nonExecutableUnits } = partitionExecutableScenarios(parsed.scenarios)
    if (nonExecutableUnits.length > 0) {
      console.error(
        `DISPATCH_EMPTY_UNITS_EXCLUDED\n  ${nonExecutableUnits.length} non-skipped unit(s) carry no steps, checks, or setup_steps and cannot be dispatched: `
        + nonExecutableUnits.map(s => s.id).join(', '),
      )
    }
    scenarios = executable.map(s => ({ ...s, testable: true }))
    const reconciled = reconcileScenariosWithTask(scenarios, task.scenarios || [])
    const taskById = new Map((task.scenarios || []).map(s => [s.id, s]))
    // Regression fix (executed re-review of 941dd735+b5c9cff5): this literal used to omit
    // `status_reason` entirely, so a scheduling-blocked unit (DEPENDENCY_UNMET/SETUP_BLOCKED
    // — see isSchedulingBlocked/SCHEDULING_BLOCK_CODES above) with no result.json silently
    // lost its structured reason on every resume that reaches this branch (any v2 run,
    // sharded or monolith). Once dropped, isSchedulingBlocked no longer recognized the
    // unit, statusForScheduling reported the literal terminal 'blocked', and a later resume
    // could never re-select it — the reopened round re-completed the stage dispatching
    // nothing, and persistBlockedReasons never got a chance to re-add the lost reason
    // (nothing re-evaluates a unit selectEligibleUnits never even sees as a candidate).
    //
    // Carried forward the same conditional way steps_pass/lessons_captured/screenshots
    // already are — only for a unit this rebuild still finds terminal (`isTerminal`) whose
    // PRIOR round's entry was itself scheduling-blocked (`isSchedulingBlocked(existing)`).
    // Guarded by `!hasOwnResult` (a real result.json on disk for this unit) so a unit that
    // actually dispatched and produced a result never carries a stale reason forward — its
    // status_reason (if any) re-derives from the result each round via the consume-loop's
    // own `updateScenarioStatus` call further down, unchanged.
    const rebuiltScenarios = await Promise.all(reconciled.map(async s => {
      const mappedStatus = s.status === 'pending' || s.status === 'in_progress' ? 'pending' : s.status
      const existing = taskById.get(s.id)
      const isTerminal = existing && mappedStatus !== 'pending'
      const hasOwnResult = await fileExists(unitResultPath(scenarioContainerDir(opts.runDir, s.id)))
      const carriesSchedulingBlockReason = isTerminal && !hasOwnResult && isSchedulingBlocked(existing)
      return {
        id: s.id,
        title: s.title,
        priority: s.priority,
        status: mappedStatus,
        steps_total: (s.steps || []).length,
        steps_pass: isTerminal ? (existing.steps_pass ?? 0) : 0,
        lessons_captured: isTerminal ? (existing.lessons_captured ?? 0) : 0,
        screenshots: isTerminal ? (existing.screenshots ?? []) : [],
        ...(carriesSchedulingBlockReason ? { status_reason: existing.status_reason } : {}),
      }
    }))

    // Fix A1 (Task 2): v1 (coverageManifest === null) stays byte-identical —
    // `updatedTask.scenarios` is exactly `rebuiltScenarios`, same as before this fix.
    // v2 (frozen manifest present) routes rebuiltScenarios through materializeAndQuarantine
    // (review follow-up, Task 2 — shared materialize+quarantine I/O helper) so a browser
    // unit the just-parsed markdown dropped (truncated/corrupted test_progress.md, or a
    // stale resume — the BCIN-8337 244-vs-190 shape) is restored instead of silently
    // vanishing from task.scenarios, matching the freeze-time identity contract
    // (generateCoverageExecutionManifest, above). Extras (an id the manifest does not
    // own) are quarantined rather than dropped in place.
    //
    // Skipped-unit seeding fidelity (review follow-up, Task 2): `knownStatuses` carries
    // every RAW pre-partition parsed status (id -> status), consulted ONLY when seeding a
    // unit missing from rebuiltScenarios. A v2 unit whose raw status was 'skipped' (and
    // is therefore excluded from `executable`/`rebuiltScenarios` by
    // partitionExecutableScenarios) seeds with its true 'skipped' status instead of being
    // mislabeled 'pending'.
    //
    // v2 ONLY. The projection is defined over the manifest's `kind: 'browser'`
    // execution units; a coverage-contract v3 manifest names its units by campaign
    // and carries no such kind, so materializing a v3 manifest yields ZERO units and
    // silently wipes the v3 projection that runTestPlan just seeded
    // (projectV3Scenarios). v3 owns its own unit identity through v3ExecutionRuntime,
    // so it must pass through untouched.
    if (coverageManifest?.coverage_contract_version === 3) {
      // v3 owns its own unit identity (projectV3Scenarios seeds task.scenarios at
      // test_plan; v3ExecutionRuntime maintains them from the unit journal). It has no
      // test_progress.md to re-parse and no `kind: 'browser'` units to project, so BOTH
      // arms below would rebuild it to zero and silently erase the v3 projection —
      // observed as "non-terminal units but none are runnable" at execution. Pass through.
      updatedTask = task
    } else if (coverageManifest) {
      const knownStatuses = new Map((parsed.scenarios || []).map((s) => [s.id, s.status]))
      const materialized = await materializeAndQuarantine({
        runDir: opts.runDir, manifest: coverageManifest, scenarios: rebuiltScenarios, knownStatuses,
      })
      updatedTask = { ...task, scenarios: materialized.scenarios }
    } else {
      updatedTask = { ...task, scenarios: rebuiltScenarios }
    }
  } else {
    scenarios = (task.scenarios || []).map(s => ({ ...s, testable: true, steps: s.steps || [] }))
  }

  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // Consume any completed scenario results (from prior subagent runs).
  // The progress reconciler above has already projected every on-disk result into
  // structured v1/v2 progress. This loop still folds result detail into task.json,
  // emits scenario_end, and supports the pre-structured append-log format.
  //
  // Perf: resolveProgressPath (and the readProgress it wraps) resolves the run's
  // progress-artifact FORMAT/legacyPath — invariant for the whole run, never a
  // function of which scenario is being consumed. Hoisted out of the loop below
  // (was previously called once per scenario): on a legacy run that was a full
  // monolith read+parse per scenario; on a sharded run it re-ran the entire
  // validateCanonicalProgress (every shard read + every unit re-render + edit-policy
  // diff) per scenario — O(n²) in unit count for an n-unit run. Computed once and
  // reused below; legacy v1 monolith reads inside the loop remain per-scenario
  // because they depend on that scenario's own just-written content. Named
  // distinctly from the unrelated,
  // later `resolveProgressPath` call after the loop (Task 17 site) to avoid any
  // confusion between the two independent resolutions.
  const consumeLoopProgressPath = await resolveProgressPath(opts.runDir)
  for (const scenario of updatedTask.scenarios) {
    const containerDir = scenarioContainerDir(opts.runDir, scenario.id)
    const resultPath = unitResultPath(containerDir)
    const result = await readJson(resultPath, null)
    if (!result) continue

    // Post-dispatch verification: read scenarios/<id>/meta.json for silent-fallback usage.
    // The orchestrator writes meta.json via the write-meta subcommand (atomicUnitCommit).
    // If absent (pre-commit run), skip gracefully — no false positive.
    const metaPath = unitMetaPath(containerDir)
    const meta = await readJson(metaPath, null)
    const fallbackUsed = !!meta?.fallback_used
    const allowFallback = process.env.ALLOW_FALLBACK === '1'
    const degraded = fallbackUsed && !allowFallback
    // D2: a missing / off-enum result.status must resolve to 'blocked', never silently 'pass'.
    // 'degraded' is derived from meta (not result.status) and takes precedence.
    const { status: normalizedStatus, reason: statusReason } = resolveScenarioStatus(result.status)
    const resolvedStatus = degraded ? 'degraded' : normalizedStatus

    if (degraded) {
      console.error(
        `SCENARIO_DEGRADED\n  scenario_id: ${scenario.id}\n  reason: named_agent_fallback` +
        `\n  expected_agent: ${meta?.agent_name ?? 'qa-scenario-executor'}` +
        `\n  actual_runtime: ${meta?.agent_runtime ?? 'general-purpose'}` +
        `\nRecovery: Check .claude/agents/qa-scenario-executor.agent.md model field.` +
        `\nSet ALLOW_FALLBACK=1 to run with the fallback anyway.`
      )
    }

    // Fix A1 (Task 2): a v2 run passes the frozen manifest through so an id outside its
    // browser-unit set is rejected loudly (UNIT_NOT_IN_MANIFEST) rather than silently
    // no-op'ing — a defensive backstop, since `scenario` here is always drawn from
    // `updatedTask.scenarios`, which materializeAndQuarantine (above) already confines to
    // known manifest units for v2. v1 (coverageManifest === null) passes no manifest and
    // is byte-identical to before this fix.
    updatedTask = updateScenarioStatus(updatedTask, scenario.id, resolvedStatus, {
      steps_pass: result.steps_pass || 0,
      lessons_captured: (result.lessons || []).length,
      knowledge_required: result.knowledge_required || '',
      lessons: result.lessons || [],
      screenshots: result.screenshots || [],
      observations: result.observations || [],
      ...(statusReason && !degraded ? { status_reason: statusReason } : {}),
    }, coverageManifest ? { manifest: coverageManifest } : {})

    await appendScenarioEndEvent(opts.runDir, {
      stage: 'execution',
      attempt: 1,
      scenario_id: scenario.id,
      status: resolvedStatus,
      ...(statusReason && !degraded ? { status_reason: statusReason } : {}),
      timestamp: nowIso(),
    })

    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:result', {
      scenarioId: scenario.id,
      status: resolvedStatus,
      lessonCount: (result.lessons || []).length,
      fallback_used: fallbackUsed,
    }))

    if (await fileExists(consumeLoopProgressPath) && !hasStructuredScenarios) {
      await updateProgressFile(consumeLoopProgressPath, {
        id: scenario.id,
        title: scenario.title,
        priority: scenario.priority,
        status: resolvedStatus,
        steps: result.steps || [],
        observations: result.observations || [],
        notes: result.notes || '',
      })
    }

    // Structured v2 progress was reconciled once, from result.json ground truth,
    // before this loop. Keep the legacy v1 in-place path here; generic pre-structured
    // logs were handled by updateProgressFile just above.
    if (await fileExists(consumeLoopProgressPath) && !coverageManifest) {
      const {
        updateScenarioStepBoxes, updateScenarioStatus: updateProgressStatus,
        updateStatusSummary, UNIT_STATUS_LABEL,
      } = await import('../progress-tracking/progressMdWriter.mjs')
      const { resultComponentReason, statusText } = await import('../progress-tracking/progressGroundTruth.mjs')
      const { assembledText: progressMd } = await readProgress(opts.runDir)
      const statusUpdated = updateProgressStatus(
        progressMd, scenario.id,
        statusText(UNIT_STATUS_LABEL[resolvedStatus], resultComponentReason(result)),
      )
      const ticked = updateScenarioStepBoxes(statusUpdated, scenario.id, {
        status: resolvedStatus,
        stepsTotal: result.steps_total ?? scenario.steps_total ?? 0,
        stepsPass: result.steps_pass ?? 0,
      })

      // Recompute Status Summary from the live scenarios array (post-update).
      const counts = updatedTask.scenarios.reduce((acc, s) => {
        const k = ['pass', 'fail', 'blocked'].includes(s.status) ? s.status
                : s.status === 'pending' ? 'pending'
                : 'pending'
        acc[k] = (acc[k] || 0) + 1
        return acc
      }, { pass: 0, fail: 0, blocked: 0, pending: 0 })
      await writeLegacyProgress(opts.runDir, updateStatusSummary(ticked, {
        total: updatedTask.scenarios.length,
        completed: counts.pass,
        failed: counts.fail,
        blocked: counts.blocked,
        pending: counts.pending,
      }))
    }

    // Task 7 (coverage-contract v2): typed-dependency side effects for this unit's
    // just-processed result — no-op entirely for v1 runs (coverageManifest is null).
    if (coverageManifest) {
      await applyV2SchedulerSideEffects({
        runDir: opts.runDir, manifest: coverageManifest, containerDir,
        unitId: scenario.id, resolvedStatus,
      })
    }
  }

  const completedScenariosSoFar = updatedTask.scenarios.filter(
    s => s.status !== 'pending' && s.status !== 'error',
  ).length
  if (completedScenariosSoFar > 0) {
    // Count resumes by scenario_start events (one per REAL dispatch). Since #374 these are
    // written only by the orchestrator's mark-scenario-dispatched — the same call that
    // writes the spawn event — so this counts actual subagent dispatches, not manifest
    // emissions. A run that only ever rebuilt manifests correctly reports 0.
    const events = await readEvents(opts.runDir)
    const resumeCount = events.filter(e => e.kind === 'scenario_start' && e.stage === 'execution').length
    await appendProgressEvent(opts.runDir, {
      stage: 'execution',
      attempt: 1,
      resume_count: resumeCount,
      timestamp: nowIso(),
    })
  }

  // 3C: If prompt-on-missing-findings is enabled, check for zero-finding scenarios
  if (process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS === '1') {
    const zeroFindingScenario = await findJustCompletedZeroFindingsScenario(updatedTask, opts.runDir)
    if (zeroFindingScenario) {
      const fpManifest = {
        type: 'findings_prompt',
        scope: 'scenario',
        scenario_id: zeroFindingScenario.id,
        findings_count: 0,
        result_path: unitResultPath(scenarioContainerDir(opts.runDir, zeroFindingScenario.id)),
      }
      const fpManifestPath = join(opts.runDir, `spawn_manifest_findings_prompt_${zeroFindingScenario.id}.json`)
      await writeJson(fpManifestPath, fpManifest)
      await saveState({ ...state, task: updatedTask, run })
      throw spawnSignal(fpManifestPath)
    }
  }

  const { task: stagedTask, run: stagedRun } = await beginStageWithEvent(updatedTask, run, 'execution', { runDir: opts.runDir })

  // ---- Stage 6 scenario selection: serial single OR parallel lane batch (default 5) ----
  const { testable: allTestable } = buildExecutionPlan(scenarios)
  const requestedTestable = opts.scenarioFilter
    ? filterByIds(allTestable, opts.scenarioFilter)
    : allTestable

  // QA_BROWSER_LANES (default 5) drives fan-out; QA_BROWSER_PARALLEL=false forces serial.
  const laneCount = resolveLaneCount(process.env)
  // The deps/setup eligibility inputs (events, statusById, dependencyViewFor, setup-block
  // journal reads, evaluate) are built once by buildEligibilityInputs (above) — the SAME
  // construction the resume-reopen probe at the top of this function already used to
  // decide whether to even fall through to here (review finding #1).
  const {
    generationFor, statusById, evaluate,
  } = await buildEligibilityInputs({ task: stagedTask, runDir: opts.runDir, coverageManifest })
  const scopeHasPending = requestedTestable.some(
    (scenario) => ['pending', 'error'].includes(statusById.get(scenario.id)),
  )
  let testable = opts.scenarioFilter && scopeHasPending ? requestedTestable : allTestable
  if (opts.scenarioFilter && !scopeHasPending) {
    console.log('[execution] requested scenario scope is terminal; resuming with the next pending batch')
  }

  // selectEligibleUnits (coverage-contract/eligibility.mjs) never stops scanning early
  // when nothing has been selected yet (its cutoff is `selected.length >= limit`, and
  // that never trips at 0) — so whenever `selected` comes back empty, `blockedByUnit`
  // already carries every candidate's reason, not just a prefix. That is exactly the
  // "evaluate ALL remaining pending candidates" Task 5 asks for, with no second pass.
  const selectFrom = (candidates) =>
    selectEligibleUnits({ candidates, evaluate, limit: laneCount > 1 ? laneCount : 1 })

  let selectResult = selectFrom(testable)
  let selected = selectResult.selected
  if (selected.length === 0 && opts.scenarioFilter && testable !== allTestable) {
    console.log('[execution] requested scenario scope has no runnable units; resuming with the next pending batch')
    testable = allTestable
    selectResult = selectFrom(testable)
    selected = selectResult.selected
  }

  if (selected.length === 0) {
    // Fix A2 (Task 5): persist WHY every remaining pending unit didn't run — into
    // task.scenarios and (v2) the sharded progress store — BEFORE completing the stage,
    // so a later resume or the final report can read machine-readable reasons instead of
    // re-deriving "no result.json produced" from nothing.
    const taskWithBlockedReasons = await persistBlockedReasons({
      task: stagedTask, runDir: opts.runDir, blocked: selectResult.blocked, coverageManifest,
    })
    // Plan-D end-of-run wiring: if the persistence probe ran, persist the prefix-scoped
    // scratch GC commands for the live orchestrator to execute. Idempotent + prefix-scoped
    // (can never touch lane sessions or the canonical object). No-op when the probe was off.
    const gc = planEndOfRunScratchGc({ runDir: opts.runDir, preflight: run.preflight })
    if (gc.emit) {
      await writeJson(join(opts.runDir, 'scratch_gc.json'), { generated_at: nowIso(), commands: gc.commands })
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:scratch-gc', { commandCount: gc.commands.length }))
    }
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(taskWithBlockedReasons, stagedRun, 'execution', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  // Fix A2 (Task 5) re-entry: a unit about to dispatch this round may still carry a
  // PRIOR round's scheduling-blocked status (a run whose progress store already rebuilt
  // task.scenarios fresh this resume — see the `hasProgress` branch above — has nothing
  // left to clear here; this is a no-op for that case). Clear the stale 'blocked' status
  // and its structured status_reason now rather than let them linger under a unit that
  // is, this very round, actually being dispatched.
  const dispatchTask = selected.reduce((acc, s) => {
    const current = (acc.scenarios || []).find((sc) => sc.id === s.id)
    if (!current || !isSchedulingBlocked(current)) return acc
    return updateScenarioStatus(acc, s.id, 'pending', { status_reason: undefined },
      coverageManifest ? { manifest: coverageManifest } : {})
  }, stagedTask)

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runExecution: run.strategy_test_run_dir is missing — Stage 1 must complete first')

  // Plan-D wiring: populate the Phase-2 prompt opts from the run-dir invariants.json (QPO
  // contract) + the run's live preflight/capture signals. All default OFF when their signal
  // is absent → the prompt is byte-identical to the pre-Plan-D `{ strategyTestRunDir }` call.
  // A MISSING invariants.json is the normal default-off case (→ null); a PRESENT-but-corrupt
  // file must fail loudly with the path, not as a bare SyntaxError mid-stage.
  const invariantsPath = join(opts.runDir, 'invariants.json')
  let invariantsDoc = null
  try {
    invariantsDoc = await readJson(invariantsPath, null)
  } catch (err) {
    throw new Error(`runExecution: invariants.json present but invalid JSON (${invariantsPath}): ${err.message}`)
  }
  // Shape guard: the QPO contract is an array or { invariants: [...] }. A present-but-malformed
  // shape must fail loudly here (with the path), not silently disable the oracle downstream.
  if (invariantsDoc != null && !Array.isArray(invariantsDoc) && !Array.isArray(invariantsDoc.invariants)
      && invariantsDoc.invariants != null) {
    throw new Error(`runExecution: invariants.json has an invalid shape (${invariantsPath}): expected an array or { invariants: [...] }`)
  }

  // Init progress file if it does not exist (independent of which scenarios dispatch this round).
  // Task 17 obligation 1 (inverted-guard fix): `progressPath` is undefined
  // exactly when readProgress succeeded with the sharded (canonical) format
  // — resolveProgressPath's own doc comment — which is the COMMON case for
  // any v2 run by the time Stage 6 runs (progressPlanningStage's Stage 3
  // always calls initializeProgressStore first). Without the `progressPath &&`
  // guard, `fileExists(undefined)` silently resolves false and this block used
  // to call `initProgressFile(undefined, ...)` on EVERY canonical run — a raw
  // TypeError, not a domain error. A canonical run's progress store is never
  // (re)created here: initialization is the planning stage's job, and the
  // single-writer repository (mutateProgressUnit) is the only sanctioned
  // mutator once it exists — this block stays a legacy-only no-op for it.
  const progressPath = await resolveProgressPath(opts.runDir)
  if (progressPath && !(await fileExists(progressPath))) {
    const objectsToCreate = await readObjectsManifest(opts.runDir)
    const standaloneFiles = (objectsToCreate?.standalone_files || []).map(f => ({
      object_name: f.name,
      file_extension: f.name.includes('.') ? '.' + f.name.split('.').pop() : '',
      ready: isObjectEntryReady(f),
    }))
    const platformObjects = (objectsToCreate?.strategy_objects || []).map(o => ({
      object_name: o.name,
      object_type: o.object_type,
      ready: isObjectEntryReady(o),
      save_location: o.target_location,
    }))
    const dependencyType = standaloneFiles.length > 0 && platformObjects.length > 0
      ? 'files_and_objects'
      : standaloneFiles.length > 0 ? 'files_only'
      : platformObjects.length > 0 ? 'objects_only'
      : 'none'

    await initProgressFile(progressPath, {
      envInfo,
      issueKey: task.run_id,
      dependencyType,
      prerequisites: { standalone: standaloneFiles, platform: platformObjects },
      scenarios,
    })
  }

  // NOTE: run.preflight / run.capture are populated by the LIVE preflight + capture-capability
  // steps, deferred to a live-agent session (SKILL.md / SKIPPED.md). Until then they are absent
  // → every Phase-2 feature is OFF. Build one prompt per dispatched scenario.
  //
  // Task 3 (checklist 3, A8): load the exec_briefing.md template ONCE per stage invocation
  // (not per unit) — loadExecBriefing() is a real file read, and every dispatched unit this
  // round splices in the exact same template text, only the substituted scratchDir differs.
  const briefingText = loadExecBriefing()

  // Task 6 (checklist 3, A5/A8): prompt/scratch/lane assembly itself now lives in
  // buildExecutionRequests (shared with prep-batch, prepBatch.mjs) — this stage keeps only
  // the pieces that are its own: deciding effectiveLanes/laneSessions (a scheduling decision
  // tied to THIS dispatch round), building the spawn_manifest_* artifact, and the debug log.
  let manifest
  let manifestPath
  if (laneCount > 1) {
    // Parallel: round-robin the batch across per-lane sessions; each (re)dispatch is fenced into
    // its own attempts/<gen>/ container (Plan-B). The orchestrator runs the Stage-5.5 lane
    // preflight (lane_sessions / lane_count) and commits each unit with --parallel true.
    // Provision only as many lanes as there are scenarios in this batch — a partial final batch
    // must not make the preflight open idle browsers.
    const effectiveLanes = Math.min(laneCount, selected.length)
    const laneSessions = laneSessionNames(opts.runDir, effectiveLanes)
    // Task 3 (checklist 3, A8): buildExecutionRequests creates every dispatched request's
    // scratch dir BEFORE returning, so it already exists by the time the executor reads the
    // briefing's "It already exists" claim — never lazily created by the executor itself.
    const { entries } = await buildExecutionRequests({ run }, {
      runDir: opts.runDir, envInfo, invariantsDoc, briefingText, selected, generationFor,
      parallel: true, laneSessions,
    })
    manifest = buildScenarioBatchManifest(opts.runDir, entries, { laneCount: effectiveLanes, laneSessions })
    manifestPath = join(opts.runDir, 'spawn_manifest_exec_batch.json')
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:select-batch', {
      scenarioIds: selected.map((s) => s.id),
      laneCount: effectiveLanes,
      requestedLanes: laneCount,
      laneSessions,
    }))
  } else {
    // Serial: single-request, canonical container + shared session (byte-identical legacy path).
    // Task 3 (checklist 3, A8): same scratch-dir creation as the parallel branch above —
    // before the manifest is written, so it exists once the executor reads its prompt.
    const { entries } = await buildExecutionRequests({ run }, {
      runDir: opts.runDir, envInfo, invariantsDoc, briefingText, selected, generationFor,
      parallel: false,
    })
    const { scenario, prompt, promptOpts, generation } = entries[0]
    manifest = buildScenarioManifest(opts.runDir, scenario, prompt, { generation })
    manifestPath = join(opts.runDir, `spawn_manifest_exec_${scenario.id}.json`)
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:select', {
      scenarioId: scenario.id,
      position: testable.indexOf(scenario) + 1,
      c3Enabled: promptOpts.c3Enabled,
      persistenceProbeEnabled: promptOpts.persistenceProbeEnabled,
      boundInvariants: promptOpts.boundInvariants.length,
    }))
  }
  // Fail before writing the manifest: every dispatched unit's prompt references these
  // credentials, so a missing one costs a lane, a browser and a login attempt per unit
  // to rediscover inside the subagent — and leaves lanes free to improvise instead.
  assertRequiredEnv(manifest, process.env)
  await writeJson(manifestPath, manifest)

  // #374: NO scenario_start is written here. Emitting a manifest is not a dispatch — the
  // orchestrator may rebuild one (resume, reconcile, lane repack) without ever spawning a
  // subagent, and charging the retry budget for that let a scenario exhaust its attempts
  // having never run. The attempt is booked by `mark-scenario-dispatched --attempt
  // <request.generation>` after the spawn actually happens; runStageMarkDispatched.mjs is
  // the sole writer of scenario_start.
  await saveState({ ...state, task: dispatchTask, run: stagedRun })
  throw spawnSignal(manifestPath)
}

async function runUserPlanApprovalStage(state, opts) {
  const manifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (manifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    const { runV3ApprovalStage } = await import('./v3ApprovalStage.mjs')
    return runV3ApprovalStage(state, opts)
  }
  return runProgressApprovalStage(state, opts)
}

async function runKnowledgeSave(state, opts) {
  const { task, run } = state
  const stage = task.stages.knowledge_save
  if (stage?.status === 'completed' || stage?.status === 'skipped') return state

  const repoRoot = resolveRepoRoot()
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')

  // Idempotent: if finalize already ran, mark completed without re-running. This MUST come
  // before the Phase 1c usability check below: a finalized run is deliberately no longer
  // `active`, so asserting usability first would turn every legitimate resume into a skip.
  // resolveStrategyTestRunDir is the non-throwing read (absolute wins; legacy relative
  // resolves against this checkout).
  const boundRunDir = resolveStrategyTestRunDir(run, repoRoot)
  if (boundRunDir !== null && existsSync(join(boundRunDir, 'cost_report.json'))) {
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'knowledge_save', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  // Phase 1c (BCIN-8194): this skip is how the run silently lost every finding. A binding
  // that is missing, stranded in a deleted worktree, or no longer active must be LOUD —
  // recorded in task.json with its real reason AND printed — never a 40ms no-op nobody sees.
  let strategyTestRunDir
  try {
    strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot, stage: 'knowledge_save' })
  } catch (err) {
    console.error(`[knowledge_save] SKIPPED — this run captured no durable knowledge:\n${err.message}`)
    const { task: skippedTask, run: skippedRun } = await finishStageWithEvent(task, run, 'knowledge_save', {
      runDir: opts.runDir, status: 'skipped', skipped_reason: err.message.split('\n')[0].slice(0, 300),
    })
    return { ...state, task: skippedTask, run: skippedRun }
  }

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'knowledge_save', { runDir: opts.runDir })

  const result = spawnSync(process.execPath, [stCli, 'finalize', strategyTestRunDir, '--repo-root', repoRoot, '--json'], { encoding: 'utf8', timeout: 30 * 60 * 1000 })
  if (result.signal === 'SIGTERM') {
    console.log(`[knowledge_save] finalize timed out after 30 minutes — check status: ${stCli} finalize ${strategyTestRunDir}`)
    const { task: skippedTask, run: skippedRun } = await finishStageWithEvent(updatedTask, updatedRun, 'knowledge_save', { runDir: opts.runDir, status: 'skipped', skipped_reason: 'finalize timed out after 30 minutes' })
    return { ...state, task: skippedTask, run: skippedRun }
  }
  if (result.status !== 0) {
    const errOut = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n')
    console.log(`[knowledge_save] finalize failed: ${errOut.split('\n')[0]}`)
    console.log(`[knowledge_save] retry: ${stCli} finalize ${strategyTestRunDir} --repo-root ${repoRoot} --json`)
    const { task: skippedTask, run: skippedRun } = await finishStageWithEvent(updatedTask, updatedRun, 'knowledge_save', { runDir: opts.runDir, status: 'skipped', skipped_reason: errOut.split('\n')[0].slice(0, 200) })
    return { ...state, task: skippedTask, run: skippedRun }
  }

  const { task: completedTask, run: completedRun } = await finishStageWithEvent(updatedTask, updatedRun, 'knowledge_save', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}

async function maybeWriteDerivedRunUsage(runDir) {
  if (process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE === '1') return
  const { canonical } = await aggregateRunUsage({ runDir })
  await writeJson(join(runDir, 'run_usage.json'), canonical)
}

async function runFinalReport(state, opts) {
  const { task, run } = state
  const stage = task.stages.final_report
  if (stage?.status === 'completed') {
    return await closeOnceIfNeeded(state, opts)
  }

  await maybeWriteDerivedRunUsage(opts.runDir)

  const reportPath = join(opts.runDir, 'final_report.md')

  // Resume: subagent already wrote final_report.md
  if (stage?.status === 'in_progress' && existsSync(reportPath)) {
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'final_report', { runDir: opts.runDir })
    return await closeOnceIfNeeded({ ...state, task: completedTask, run: completedRun }, opts)
  }

  // Read spawn events once — used for retry guard and attempt numbering below.
  const frSpawnCount = (await readEvents(opts.runDir))
    .filter(e => e.kind === 'spawn' && e.stage === 'final_report').length

  // Retry guard
  if (stage?.status === 'in_progress' && frSpawnCount >= MAX_SPAWN_ATTEMPTS) {
    throw new Error(`final_report stage failed after ${frSpawnCount} spawn attempts. Missing: final_report.md`)
  }

  // Build prompt + manifest
  const { buildFinalReportPrompt, buildFinalReportManifest, resolvePlannedScenarios } = await import('../run-reporting/finalReportBuilder.mjs')
  const scenarioResults = []
  const { readdir } = await import('node:fs/promises')
  const entries = await readdir(opts.runDir).catch(() => [])
  // Per-unit rework: results live under scenarios/<id>/result.json.
  const scenarioDirs = await listUnitDirNames(opts.runDir)
  for (const id of scenarioDirs.sort()) {
    const r = await readJson(unitResultPath(scenarioContainerDir(opts.runDir, id)), null)
    if (r) scenarioResults.push(r)
  }
  // D3: the Total must reflect ALL planned scenarios — not just those with a result.json.
  // A scenario that never completed (executor crash, MAX_SPAWN_ATTEMPTS exhausted, or a
  // dependent stranded by a failed dependency) would otherwise vanish from Total entirely,
  // making a partially-broken run look clean. Synthesize a blocked entry for each planned
  // scenario that produced no result, with an explicit reason surfaced in the report.
  //
  // Fix A1 (Task 2): for a v2 run, `plannedScenarios` is resolved against the frozen
  // manifest (resolvePlannedScenarios) rather than read verbatim off task.scenarios — a
  // truncated/stale task.json projection must never undercount the report's denominator.
  // v1 (no manifest on disk) is byte-identical: resolvePlannedScenarios(null, ...) returns
  // task.scenarios unchanged. Read once, up-front, so both this and the coverage-status
  // wiring below (Task 10, Gap B) share the same value.
  const coverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  const resultIds = new Set(scenarioResults.map(r => r.scenario_id))
  const plannedScenarios = resolvePlannedScenarios({ manifest: coverageManifest, taskScenarios: task.scenarios || [] })
  // Fix A2 (Task 5): a unit the execution stage itself already persisted 'blocked' for,
  // with a structured (machine-readable) status_reason, renders that reason verbatim
  // instead of the generic synthesis below — units with a genuinely absent result and no
  // persisted reason keep today's "no result.json produced" synthesis unchanged.
  const missingResultScenarios = plannedScenarios
    .filter(s => !resultIds.has(s.id))
    .map(s => (isSchedulingBlocked(s)
      ? {
          scenario_id: s.id,
          status: 'blocked',
          status_reason: s.status_reason,
          steps_pass: 0,
          steps_total: s.steps_total ?? 0,
          observations: [`Scenario blocked before dispatch: ${JSON.stringify(s.status_reason)}`],
        }
      : {
          scenario_id: s.id,
          status: 'blocked',
          status_reason: 'no result.json produced',
          steps_pass: 0,
          steps_total: s.steps_total ?? 0,
          observations: ['Scenario produced no result.json (executor crash, retry-cap exhausted, or stranded dependency) — counted as blocked.'],
        }))
  const allScenarioResults = [...scenarioResults, ...missingResultScenarios]
  // D3: coerce a missing / off-enum status to 'blocked' (never silently 'pass').
  const counts = allScenarioResults.reduce((acc, r) => {
    const { status } = resolveScenarioStatus(r.status)
    acc[status] = (acc[status] || 0) + 1
    return acc
  }, { pass: 0, fail: 0, blocked: 0 })

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runFinalReport: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const findingsSection = await buildFindingsSectionForReport(opts.runDir, entries)

  // Task 10 (Gap B): wire the run's three-level coverage summary (Task 8) + flattened
  // check_results (Task 6) into the final report prompt. Mirrors showStatus.mjs's
  // loadCoverageSummary composition of the SAME exported pure helpers, reusing
  // scenarioResults already read above (each v2 result.json already carries its own
  // check_results[] — atomicUnitCommit.mjs's extendResultWithChecks) instead of
  // re-reading every result.json a second time. Stays null/[] for a v1 run (no
  // coverage_execution_manifest.json) so buildFinalReportPrompt's v1 rendering is
  // byte-identical to before this wiring.
  let coverageStatus = null
  let checkResults = []
  if (coverageManifest) {
    checkResults = scenarioResults.flatMap((r) => r.check_results || [])
    const reviewWaiver = await readJson(join(opts.runDir, 'review_waiver.json'), null)
    const progressForCoverageText = await readProgressTextOrNull(opts.runDir)
    const setupSteps = progressForCoverageText !== null
      ? buildSetupStepsCounts(parseTestProgress(progressForCoverageText).scenarios)
      : null
    coverageStatus = buildCoverageSummary({ manifest: coverageManifest, checkResults, setupSteps, reviewWaiver })
  }

  // Immutable content-addressed snapshots for the summarizer prompt (Task 5) — never
  // the mutable root artifact names. Best-effort: any of the three may legitimately be
  // absent (e.g. a v1 run with no objects to create) and buildFinalReportPrompt
  // degrades to an explicit unavailability note rather than crashing final_report.
  const [progressSnapshot, objectsSnapshot, reviewSnapshot] = await Promise.all([
    materializeProgressSnapshot(opts.runDir).catch(() => null),
    materializeObjectsSnapshot(opts.runDir).catch(() => null),
    materializeReviewResultSnapshot(opts.runDir).catch(() => null),
  ])

  const prompt = buildFinalReportPrompt({
    runId: task.run_id,
    runDir: opts.runDir,
    // D3: total counts every planned scenario, including those with no result.json.
    summary: { total: allScenarioResults.length, ...counts },
    progressSnapshotPath: progressSnapshot?.path ?? null,
    objectsSnapshotPath: objectsSnapshot?.path ?? null,
    reviewSnapshotPath: reviewSnapshot?.path ?? null,
    scenarioResults: allScenarioResults,
    outputFile: reportPath,
    strategyTestRunDir,
    costReportAvailable: existsSync(join(strategyTestRunDir, 'cost_report.json')),
    findingsSection,
    coverageStatus,
    checkResults,
    // Phase 2a: gates the execution stage recorded as waived. Read back from the metrics
    // artifact (the authoritative record of what was ACTUALLY waived) rather than the raw
    // waiver file, so a waiver for a gate that never violated is not reported as one.
    gateWaivers: (await readJson(join(opts.runDir, 'coverage_v3_metrics.json'), null))?.gate_waivers ?? [],
    // Phase 1c: a skipped knowledge_save means nothing durable was captured. Surface it.
    knowledgeSaveSkipped: task.stages.knowledge_save?.status === 'skipped'
      ? (task.stages.knowledge_save.skipped_reason ?? 'knowledge_save was skipped')
      : null,
  })
  const manifest = buildFinalReportManifest(opts.runDir, prompt)
  const manifestPath = join(opts.runDir, 'spawn_manifest_final_report.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'final_report', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'final_report', subagent: 'qa-run-summarizer',
    attempt: frSpawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

async function runSuggestionGeneration(state, opts) {
  const runId = state.run.run_id
  const strategyTestRunDir = state.run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runSuggestionGeneration: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const { manifestPath } = await (await import('../run-reporting/suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir, strategyTestRunDir })
  console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  return state
}

async function runReproReport(state, opts) {
  const runId = state.run.run_id
  const { manifestPath } = await (await import('../run-reporting/reproReportBuilder.mjs')).runReproReport({ runId, runDir: opts.runDir })
  if (manifestPath) console.log(`SPAWN_MANIFEST: ${manifestPath}`)
  return state
}

async function runGithubIssues(state, opts) {
  const runId = state.run.run_id
  await (await import('../defect-detection/githubIssuesStage.mjs')).runGithubIssuesStage({
    runId,
    runDir: opts.runDir,
  })
  return state
}

// Close the shared playwright-cli session. Best-effort; never throws.
// `spawn` is injected to make this testable without spying on node:child_process.
export function closeSharedSession(runDir, spawn = spawnSync) {
  try {
    const sessionName = deriveSessionName(runDir)
    spawn('playwright-cli', [`-s=${sessionName}`, 'close'], { stdio: 'ignore' })
  } catch {
    // Cleanup is best-effort; never block run completion on it.
  }
}

// Close the shared session exactly once per run. Subsequent calls are no-ops
// (avoids spawning `playwright-cli close` on every later-stage CLI invocation
// after final_report has already completed). Returns the (possibly updated) state.
// `deps` is dependency-injected for testability.
export async function closeOnceIfNeeded(
  state,
  opts,
  deps = { close: closeSharedSession, save: saveState }
) {
  if (state.run?.pw_session_closed_at) return state
  deps.close(opts.runDir)
  const updatedRun = { ...state.run, pw_session_closed_at: nowIso() }
  const updatedState = { ...state, run: updatedRun }
  try {
    await deps.save(updatedState)
  } catch {
    // Persistence is best-effort; the marker is on the returned state so the
    // current process won't double-close even if disk write failed.
  }
  return updatedState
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
