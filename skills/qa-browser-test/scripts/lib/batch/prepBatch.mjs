import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
// Task 6 (checklist 3, batch orchestration ergonomics, fix A5/A8) — I/O layer for
// `prep-batch`: deterministically prepare a dispatch batch's prompts/scratch dirs/lane
// plan WITHOUT spending an attempt or appending an event. Reuses, never re-derives:
//   - buildEligibilityInputs / selectEligibleUnits (coverage-contract/eligibilityInputs.mjs,
//     coverage-contract/eligibility.mjs) — the SAME predicate runExecution's Stage 6
//     dispatch uses for selection.
//   - buildExecutionRequests (scenario-execution/executionRequests.mjs) — the SAME prompt/scratch/lane
//     assembly runExecution's Stage 6 dispatch uses.
//   - resolveLaneAccounts (browser-session/laneAuth.mjs) — informs the record's
//     `lane_mode`; purely informational here. It never gates selection — ensureLanesAuthed
//     is the separate preflight verb that actually blocks a bad lane-account shape before
//     a real dispatch, and this module never calls it.
//
// Idempotent + generation-stable: reconcileFromDisk (unit-commit/reconciler.mjs) runs
// first — the SAME disk-is-source-of-truth reconciliation every other stage already runs
// before it reads task.json (pipeline/stageEntryReconcile.mjs) — so a unit committed since the last
// prep-batch call is already reflected in task.scenarios' status by the time selection
// runs here. On an already-reconciled run this is a true no-op (no event append, no
// task.json content change beyond its own `updated_at` stamp) — the reason two back-to-back
// calls with nothing new on disk produce a byte-identical prepared_batch.json, and
// `generationFor` (attemptCount-from-events + 1) never bumps: no scenario_start event was
// ever written by this path.
//
// Finding 2 (reconcile parity): reconcileProgress (progress-tracking/progressReconciler.mjs)
// runs SECOND — the SAME second reconcile runExecution itself performs (executionStage.mjs,
// unconditionally whenever progress exists) before it ever derives scenarios/builds prompts.
// Skipping it left a v2 checks-model unit's per-check projected-status glyph (only ever
// written by updateCheckBoxById, inside reconcileProgress) possibly stale in prep's stored
// prompt — divergent from what a fresh runExecution/dispatch-batch rebuild would embed for
// the identical on-disk state. Like reconcileFromDisk, it never appends an event and never
// spends an attempt (it only rewrites test_progress.md/its shards).
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { mergeConfig, loadDotenv } from '../../../../../lib/env.mjs'
import { loadState } from '../run-context/workflowState.mjs'
import { ensureRunCapture } from '../defect-detection/captureProbe.mjs'
import { reconcileFromDiskWithAdmission as reconcileFromDisk } from '../unit-commit/reconcileOnEntry.mjs'
import { reconcileProgress } from '../progress-tracking/progressReconciler.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { partitionExecutableScenarios } from '../scenario-execution/executableScenarios.mjs'
import { buildExecutionPlan, loadExecBriefing } from '../scenario-execution/scenarioRunner.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { librarySetupBlocked, requiredLibraryRuntimeEnvironment } from '../environment/libraryExecutionPolicy.mjs'
import { resolveLaneAccounts, effectiveLaneCount, formatLaneFallbackWarning } from '../browser-session/laneAuth.mjs'
import { planBatchSlotFill } from './slotFillPlan.mjs'
import { assertNoInFlightBatch } from './inFlightGuard.mjs'
import { hasV2Signal, assertV2ManifestPresence } from '../coverage-contract/v2ManifestGuard.mjs'
import { buildEligibilityInputs } from '../coverage-contract/eligibilityInputs.mjs'
import { buildExecutionRequests } from '../scenario-execution/executionRequests.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
import { buildPreparedBatch, validatePreparedBatch } from './preparedBatch.mjs'
import {
  resolvePinnedSessionOwnerDir, resolveSessionOwnerInput,
} from '../browser-session/sessionOwnerDir.mjs'
import { buildPreparedRequest } from './preparedRequestIdentity.mjs'

// Pure-ish object shaping (no I/O of its own — `testProgressText` is already read): the
// full-bodied scenario list buildExecutionPlan/buildScenarioPrompt need (steps/checks/
// depends_on). Mirrors runExecution's own hasProgress/no-progress split (executionStage.mjs)
// MINUS the task.json-repair half (reconcileScenariosWithTask / materializeAndQuarantine):
// prepBatch never persists task.json, so it never needs to REPAIR it — only to read the
// bodies test_progress.md (or, absent that, task.scenarios itself) already carries.
function deriveScenarios({ task, testProgressText, progress }) {
  if (testProgressText === null) {
    return (task.scenarios || []).map((s) => ({ ...s, testable: true, steps: s.steps || [] }))
  }
  const parsed = progress?.parsed ?? parseTestProgress(testProgressText)
  const { executable } = partitionExecutableScenarios(parsed.scenarios)
  return executable.map((s) => ({ ...s, testable: true }))
}

/**
 * Pure-ish (console.warn only): decide how wide this batch may actually fan out.
 *
 * IMPORTANT 4 (post-checklist-3 review): the lane COUNT is resolved from the SAME merged env
 * (`env` + `.env`, env wins) the lane CREDENTIALS come from. It used to read `process.env`
 * directly while credentials came from mergeConfig(process.env, loadDotenv()) — and run.sh's
 * prep-batch/dispatch-batch/commit-batch branches `exit` before it sources the parsed env
 * exports, so `.env` never reached process.env for these verbs. An operator whose `.env` said
 * `QA_BROWSER_PARALLEL=false` got a 5-lane batch whose accounts then resolved to
 * serial-fallback: CRITICAL 1 as the DEFAULT outcome.
 *
 * CRITICAL 1: a `serial-fallback` decision means every lane would resolve to the ONE shared
 * default account, so the fan-out narrows to a single lane here — and the fallback is
 * announced. `formatLaneFallbackWarning` previously had exactly one caller (inside
 * ensureLanesAuthed, which dispatch skips for a non-parallel batch), so neither verb printed
 * anything at all.
 */
function resolveLanePlan(envConfig) {
  const laneCount = resolveLaneCount(envConfig)
  const decision = resolveLaneAccounts(envConfig, laneCount)
  if (decision.mode === 'setup-blocked') throw librarySetupBlocked(decision.reason)
  if (decision.mode === 'serial-fallback') console.warn(formatLaneFallbackWarning(decision.reason))
  return { mode: decision.mode, lanes: effectiveLaneCount(decision, laneCount) }
}

/**
 * I/O: prepare (and persist) the next dispatch batch for `runDir` — deterministic and
 * idempotent. Never appends an event, never spends an attempt: `generationFor` (from
 * buildEligibilityInputs) reflects prior REAL dispatches only (events.jsonl scenario_start),
 * and this function never writes one.
 *
 * @returns {Promise<{ record: object, path: string, blocked: Map }>}
 */
export async function prepBatch({ runDir, sessionOwnerDir, dispatchAdvanceClaim }) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('prepBatch: runDir must be a non-empty string')
  }

  // ONE merged env for every decision below — lane count, lane credentials, and the
  // re-prep override all read from it (see resolveLanePlan for why that matters).
  const envConfig = mergeConfig(process.env, loadDotenv())

  // Disk is the source of truth (per-unit rework invariant 2) — the same reconcile-on-entry every
  // other stage runs before reading task.json. A clean run (nothing new to fold in since the last commit) is a true no-op.
  await reconcileFromDisk(runDir, { sessionOwnerDir, dispatchAdvanceClaim })

  // CRITICAL 2: refuse to overwrite a prepared batch that is still in flight. Runs directly
  // after the reconcile (so a just-committed unit is already seen as committed) and before
  // ANY of prep's own writes, so a refused re-prep leaves the run byte-identical.
  const activeUnitIds = await assertNoInFlightBatch({ runDir, envConfig })
  const priorRecord = await readJson(join(runDir, 'batches', 'prepared_batch.json'), null)
  if (activeUnitIds.length > 0) validatePreparedBatch(priorRecord)
  const effectiveSessionOwnerDir = activeUnitIds.length > 0
    ? resolvePinnedSessionOwnerDir({ persistedSessionOwnerDir: priorRecord.session_owner_dir,
        suppliedSessionOwnerDir: sessionOwnerDir, caller: 'prepBatch active prepared batch' })
    : resolveSessionOwnerInput(sessionOwnerDir, 'prepBatch')

  const state = await loadState(runDir, { runId: process.env.RUN_ID || 'unknown', qaPlanPath: '', envs: null })
  const { task } = state
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const envInfo = requiredLibraryRuntimeEnvironment(
    await readJson(join(runDir, 'context', 'environment.json'), {}), envConfig)
  const invariantsDoc = await readJson(join(runDir, 'invariants.json'), null)

  // Finding 2 parity: mirror runExecution's SECOND reconcile precisely, in the same order
  // (reconcileFromDisk above, THEN reconcileProgress here). The v2-identity guard reads the
  // PRE-reconcile progress text — same as runExecution's Fix A2 (Task 3) — because
  // reconcileProgress is itself a write and must never run before this fail-closed check.
  const progressBeforeReconcile = await readProgressTextOrNull(runDir)
  const scenarioIdsForV2Guard = (task.scenarios || []).map((s) => s.id)
  if (hasV2Signal({ progressText: progressBeforeReconcile, scenarioIds: scenarioIdsForV2Guard })) {
    assertV2ManifestPresence({
      progressText: progressBeforeReconcile, scenarioIds: scenarioIdsForV2Guard,
      manifest: coverageManifest, hint: `runDir=${runDir}`,
    })
  }
  if (progressBeforeReconcile !== null) {
    await reconcileProgress(runDir)
  }
  const testProgressText = await readProgressTextOrNull(runDir)

  const progress = await readProgressOrNull(runDir)
  const scenarios = deriveScenarios({ task, testProgressText, progress })
  const { testable } = buildExecutionPlan(scenarios)
  const { generationFor, evaluate } = await buildEligibilityInputs({ task, runDir, coverageManifest })

  // The lane plan gates SELECTION, not just the record's label: a non-parallel plan takes
  // exactly one unit, on no lane, with serial-shaped paths.
  const lanePlan = resolveLanePlan({ ...envConfig, ...envInfo })
  const { activeRequests, selected, blocked, parallel, laneSessions } = planBatchSlotFill({
    runDir, testable, evaluate, lanePlan, activeUnitIds, priorRecord, envInfo, coverageManifest,
  })
  const briefingText = loadExecBriefing()
  const { entries } = selected.length > 0
    ? await buildExecutionRequests({ run: await ensureRunCapture(state) }, {
      runDir, envInfo, invariantsDoc, briefingText, selected, generationFor, parallel,
        laneSessions, coverageManifest, sessionOwnerDir: effectiveSessionOwnerDir })
    : { entries: [] }

  const newRequests = entries.map((entry) => buildPreparedRequest(runDir, entry, parallel))
  const requests = [...activeRequests, ...newRequests]

  const record = buildPreparedBatch({ runDir, manifestContentHash: coverageManifest?.content_hash ?? null,
    laneMode: lanePlan.mode, sessionOwnerDir: effectiveSessionOwnerDir, requests })
  validatePreparedBatch(record)

  const path = join(runDir, 'batches', 'prepared_batch.json')
  await writeJsonAtomic(path, record)
  return { record, path, blocked }
}

/**
 * CLI adapter for runStage.mjs's `prep-batch <runDir>` sub-verb. Prints a summary — path,
 * hashes, counts — NEVER full prompt bodies (they may carry env-derived URLs/usernames via
 * the playwright-cli skill-ref block). Exits 0 on success, 2 on a thrown error (mirrors
 * ensure-lanes-authed's CLI adapter).
 */
export async function runPrepBatchCli({ runDir, sessionOwnerDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    console.error('Usage: runStage.mjs prep-batch <runDir>')
    process.exit(1)
    return
  }
  let result
  try {
    result = await prepBatch({ runDir, sessionOwnerDir })
  } catch (err) {
    console.error(`prep-batch: ${err.message}`)
    process.exit(2)
    return
  }
  const { record, path, blocked } = result
  console.log(JSON.stringify({
    path,
    batch_hash: record.batch_hash,
    manifest_content_hash: record.manifest_content_hash,
    lane_mode: record.lane_mode,
    request_count: record.requests.length,
    unit_ids: record.requests.map((r) => r.unit_id),
    blocked_count: blocked.size,
  }, null, 2))
}
