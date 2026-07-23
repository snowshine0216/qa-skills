// Task 7 (checklist 3, batch orchestration ergonomics, fix A5/A6) — I/O layer for
// `dispatch-batch`: the ONE place a prepared batch (batches/prepared_batch.json, written by
// prep-batch/prepBatch.mjs) turns into real scenario_start/spawn events — i.e. the
// attempt-spending boundary. VALIDATE-ALL-THEN-BOOK: every request is revalidated, in the
// fixed order below, and a single failing request aborts the ENTIRE batch (zero events)
// rather than dispatching a subset.
//
//   (1) frozen manifest content_hash === the record's own manifest_content_hash.
//   (2) rebuild every pending request's prompt via the SAME reconcile sequence +
//       buildExecutionRequests builder prepBatch used, and recompute its sha256 — must
//       equal the stored prompt_sha256 (state-drift detector).
//   (3) output_path/scratch_dir are attempt-correct for the recorded generation, and
//       scratch_dir still exists on disk.
//   (4) every pending request's unit is still eligible via the shared predicate
//       (selectEligibleUnits/evaluateUnitEligibility) at its recorded generation — this is
//       the ONLY check that catches a unit that already committed (a fresh prompt rebuild
//       can hash-match even after a commit, since buildScenarioPrompt never reads status).
//   (5) lane auth — parallel mode only; ensureLanesAuthed is invoked automatically and any
//       failed lane aborts the whole batch. serial/serial-fallback need no per-lane check.
//
// Idempotent: a request whose scenario_start already exists at its recorded generation is
// `already_dispatched` — skipped by EVERY check above (its own generation has moved on by
// now, so re-deriving its "current" prompt would legitimately hash-mismatch; that is not
// staleness, it is simply already-done work) — and never re-booked (eventsLogger's own
// `kind::stage::attempt::id` dedupe is the second line of defense, this is the first).
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { mergeConfig, loadDotenv } from '../../../../../lib/env.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { loadState } from '../run-context/workflowState.mjs'
import { reconcileFromDisk } from '../unit-commit/reconciler.mjs'
import { reconcileProgress } from '../progress-tracking/progressReconciler.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { partitionExecutableScenarios } from '../scenario-execution/executableScenarios.mjs'
import { loadExecBriefing, buildScenarioManifest, buildScenarioBatchManifest } from '../scenario-execution/scenarioRunner.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { ensureLanesAuthed } from '../browser-session/ensureLanesAuthed.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { markUnitDispatched } from '../unit-commit/runStageMarkDispatched.mjs'
import {
  attemptResultPath, attemptScratchDir, unitResultPath, scenarioContainerDir,
} from '../unit-commit/unitContainer.mjs'
import { hasV2Signal, assertV2ManifestPresence } from '../coverage-contract/v2ManifestGuard.mjs'
import { buildEligibilityInputs, buildExecutionRequests, readProgressTextOrNull } from '../pipeline/runStage.mjs'
import { validatePreparedBatch } from './preparedBatch.mjs'

// Duplicated from prepBatch.mjs's identical private helpers — Task 7's file list does not
// include modifying prepBatch.mjs (staging discipline), so these small pure functions are
// kept in lockstep by hand rather than exported across an otherwise-untouched module.
function deriveScenarios({ task, testProgressText }) {
  if (testProgressText === null) {
    return (task.scenarios || []).map((s) => ({ ...s, testable: true, steps: s.steps || [] }))
  }
  const parsed = parseTestProgress(testProgressText)
  const { executable } = partitionExecutableScenarios(parsed.scenarios)
  return executable.map((s) => ({ ...s, testable: true }))
}

function requestOutputPath(runDir, unitId, generation, parallel) {
  return parallel
    ? attemptResultPath(runDir, 'scenario', unitId, generation)
    : unitResultPath(scenarioContainerDir(runDir, unitId))
}

function staleError(reason) {
  const err = new Error(`PREPARED_BATCH_STALE: ${reason}`)
  err.code = 'PREPARED_BATCH_STALE'
  return err
}

function isAlreadyDispatched(events, request) {
  return events.some((e) => e.kind === 'scenario_start' && e.stage === 'execution' &&
    e.attempt === request.generation && e.scenario_id === request.unit_id)
}

// I/O: read + structurally validate the prepared batch. Throws NO_PREPARED_BATCH if the
// file is absent; wraps a structural defect (missing fields, or a prompt whose own sha256
// disagrees with its stored prompt_sha256 — the tamper check) as PREPARED_BATCH_STALE.
async function loadPreparedBatchOrThrow(runDir) {
  const path = join(runDir, 'batches', 'prepared_batch.json')
  const record = await readJson(path, null)
  if (!record) {
    const err = new Error(`NO_PREPARED_BATCH: no prepared batch at ${path} — run prep-batch first`)
    err.code = 'NO_PREPARED_BATCH'
    throw err
  }
  try {
    validatePreparedBatch(record)
  } catch (err) {
    if (err.code === 'INVALID_PREPARED_BATCH') throw staleError(`tampered/invalid prepared batch — ${err.message}`)
    throw err
  }
  return { record, path }
}

// Pure: check (3) — output_path/scratch_dir are attempt-correct for the recorded
// generation, and scratch_dir still exists on disk RIGHT NOW. Must run BEFORE any rebuild:
// buildExecutionRequests (used by check 2 below) itself `mkdir -p`s every entry's scratch
// dir as part of its normal contract, so checking existence AFTER that call would always
// vacuously pass — this would silently paper over a scratch dir a GC (or an operator)
// removed between prep and dispatch instead of treating it as staleness.
function assertPathsAttemptCorrect(runDir, pending, parallel) {
  for (const r of pending) {
    if (requestOutputPath(runDir, r.unit_id, r.generation, parallel) !== r.output_path) {
      throw staleError(`output_path is not attempt-correct for ${r.unit_id} at generation ${r.generation}`)
    }
    if (attemptScratchDir(runDir, 'scenario', r.unit_id, r.generation) !== r.scratch_dir) {
      throw staleError(`scratch_dir is not attempt-correct for ${r.unit_id} at generation ${r.generation}`)
    }
    if (!existsSync(r.scratch_dir)) {
      throw staleError(`scratch_dir is missing on disk for ${r.unit_id}: ${r.scratch_dir}`)
    }
  }
}

// Pure-ish (no I/O of its own beyond buildExecutionRequests's own scratch-dir mkdir): check
// (2) — re-derive each pending request's prompt via the shared buildExecutionRequests path
// and assert its recomputed sha256 still matches the stored prompt_sha256. Throws
// PREPARED_BATCH_STALE on ANY mismatch — before any event is booked. Returns the rebuilt
// `entries` (index-aligned with `pending`) so the caller can reuse them for the launch
// manifest without a third rebuild.
async function revalidatePrompts({
  runDir, run, envInfo, invariantsDoc, scenarios, pending, generationFor, parallel, laneSessions,
}) {
  const selected = pending.map((r) => {
    const scenario = scenarios.find((s) => s.id === r.unit_id)
    if (!scenario) throw staleError(`unit ${r.unit_id} is no longer testable (committed, removed, or re-scoped since prep)`)
    return scenario
  })
  const briefingText = loadExecBriefing()
  const { entries } = await buildExecutionRequests({ run }, {
    runDir, envInfo, invariantsDoc, briefingText, selected, generationFor, parallel, laneSessions,
  })
  pending.forEach((r, i) => {
    const entry = entries[i]
    if (entry.generation !== r.generation || sha256Bytes(entry.prompt) !== r.prompt_sha256) {
      throw staleError(`prompt drifted for ${r.unit_id} since prep-batch — run state changed`)
    }
  })
  return entries
}

function assertPendingEligible(pending, entries, evaluate) {
  pending.forEach((r, i) => {
    const result = evaluate(entries[i].scenario)
    if (!result.eligible) {
      throw staleError(`unit ${r.unit_id} is no longer eligible (${result.reason.code}) — it may have committed or regressed a dependency since prep`)
    }
  })
}

// I/O: parallel-mode lane auth only — serial/serial-fallback dispatch on whatever single
// (possibly lane-tagged) session prep already assigned, with no per-lane credential check
// here (ADR: `resolveLaneAccounts` already forced that fallback loud at prep time).
async function assertLanesAuthedIfParallel({ record, runDir, laneCount, ensureAuth }) {
  if (record.lane_mode !== 'parallel') return
  const envInfo = mergeConfig(process.env, loadDotenv())
  const result = await ensureAuth({ runDir, envInfo, lanes: laneCount })
  const failed = (result.lanes || []).filter((l) => l.status !== 'authed')
  if (failed.length === 0) return
  const detail = failed.map((l) => `lane ${l.lane}${l.session ? ` (${l.session})` : ''}: ${l.error ?? l.status}`).join('; ')
  const err = new Error(`LANE_AUTH_FAILED: dispatch aborted before any attempt was spent — ${detail}`)
  err.code = 'LANE_AUTH_FAILED'
  err.lanes = failed
  throw err
}

// I/O: build the launch manifest from already-rebuilt `entries` (reuses
// buildScenarioBatchManifest/buildScenarioManifest — the SAME shape runExecution emits),
// asserting every declared credential is present BEFORE anything is booked.
function buildLaunchManifest(runDir, entries, { parallel, effectiveLanes, laneSessions }) {
  if (parallel) {
    const manifest = buildScenarioBatchManifest(runDir, entries, { laneCount: effectiveLanes, laneSessions })
    return { manifest, manifestPath: join(runDir, 'spawn_manifest_exec_batch.json') }
  }
  const { scenario, prompt, generation } = entries[0]
  const manifest = buildScenarioManifest(runDir, scenario, prompt, { generation })
  return { manifest, manifestPath: join(runDir, `spawn_manifest_exec_${scenario.id}.json`) }
}

/**
 * I/O: revalidate `<runDir>/batches/prepared_batch.json` end-to-end and, only if every
 * request passes every check, book scenario_start+spawn (markUnitDispatched, attempt =
 * recorded generation) and write the launch manifest. Idempotent — already-dispatched
 * requests are reported, never re-booked.
 *
 * @param {object} input
 * @param {string} input.runDir
 * @param {typeof ensureLanesAuthed} [input.ensureAuth] - injectable for tests.
 * @returns {Promise<{ batch_hash: string, manifest_path: string|null, dispatched: string[], already_dispatched: string[] }>}
 */
export async function dispatchBatch({ runDir, ensureAuth = ensureLanesAuthed } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('dispatchBatch: runDir must be a non-empty string')
  }
  const { record } = await loadPreparedBatchOrThrow(runDir)

  await reconcileFromDisk(runDir)
  const state = await loadState(runDir, { runId: process.env.RUN_ID || 'unknown', qaPlanPath: '', envs: null })
  const { task, run } = state
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const envInfo = await readJson(join(runDir, 'context', 'environment.json'), {})
  const invariantsDoc = await readJson(join(runDir, 'invariants.json'), null)

  // (1) frozen manifest identity.
  if ((coverageManifest?.content_hash ?? null) !== record.manifest_content_hash) {
    throw staleError('coverage_execution_manifest.json content_hash no longer matches the prepared batch')
  }

  // SAME reconcile sequence prep/runExecution run (CRITICAL PARITY FACT) — a byte-identical
  // rebuild below depends on this running in the identical order.
  const progressBeforeReconcile = await readProgressTextOrNull(runDir)
  const scenarioIdsForV2Guard = (task.scenarios || []).map((s) => s.id)
  if (hasV2Signal({ progressText: progressBeforeReconcile, scenarioIds: scenarioIdsForV2Guard })) {
    assertV2ManifestPresence({
      progressText: progressBeforeReconcile, scenarioIds: scenarioIdsForV2Guard,
      manifest: coverageManifest, hint: `runDir=${runDir}`,
    })
  }
  if (progressBeforeReconcile !== null) await reconcileProgress(runDir)
  const testProgressText = await readProgressTextOrNull(runDir)
  const scenarios = deriveScenarios({ task, testProgressText })

  const events = await readEvents(runDir)
  const pending = record.requests.filter((r) => !isAlreadyDispatched(events, r))
  const alreadyDispatched = record.requests.filter((r) => isAlreadyDispatched(events, r))

  if (pending.length === 0) {
    return {
      batch_hash: record.batch_hash, manifest_path: null,
      dispatched: [], already_dispatched: alreadyDispatched.map((r) => r.unit_id),
    }
  }

  const { generationFor, evaluate } = await buildEligibilityInputs({ task, runDir, coverageManifest })
  const laneCount = resolveLaneCount(process.env)
  const parallel = laneCount > 1
  const effectiveLanes = parallel ? Math.min(laneCount, pending.length) : 0
  const laneSessions = parallel ? laneSessionNames(runDir, effectiveLanes) : []

  // (3) BEFORE (2): path attempt-correctness + existence must be checked before any
  // rebuild, since the rebuild itself would silently recreate a missing scratch dir.
  assertPathsAttemptCorrect(runDir, pending, parallel)
  // (2): rebuild every pending request's prompt and recompute its sha256.
  const entries = await revalidatePrompts({
    runDir, run, envInfo, invariantsDoc, scenarios, pending, generationFor, parallel, laneSessions,
  })
  // (4): eligibility — the check that catches an already-committed/regressed unit even
  // when its rebuilt prompt happened to hash-match.
  assertPendingEligible(pending, entries, evaluate)
  // (5): lane auth, parallel mode only.
  await assertLanesAuthedIfParallel({ record, runDir, laneCount, ensureAuth })

  // ALL validations passed — this is the only place scenario_start/spawn get booked.
  const { manifest, manifestPath } = buildLaunchManifest(runDir, entries, { parallel, effectiveLanes, laneSessions })
  assertRequiredEnv(manifest, process.env)
  for (const r of pending) {
    await markUnitDispatched({
      runDir, kind: 'scenario', unitId: r.unit_id,
      subagent: 'qa-scenario-executor', manifestPath, attempt: r.generation,
    })
  }
  await writeJson(manifestPath, manifest)

  return {
    batch_hash: record.batch_hash,
    manifest_path: manifestPath,
    dispatched: pending.map((r) => r.unit_id),
    already_dispatched: alreadyDispatched.map((r) => r.unit_id),
  }
}

/**
 * CLI adapter for runStage.mjs's `dispatch-batch <runDir>` sub-verb. Prints the outcome
 * summary — never a prompt body. Exits 0 on a successful dispatch (including an
 * all-already-dispatched idempotent replay), 2 on any typed/thrown failure.
 */
export async function runDispatchBatchCli({ runDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    console.error('Usage: runStage.mjs dispatch-batch <runDir>')
    process.exit(1)
    return
  }
  let result
  try {
    result = await dispatchBatch({ runDir })
  } catch (err) {
    console.error(`dispatch-batch: ${err.message}`)
    process.exit(2)
    return
  }
  console.log(JSON.stringify(result, null, 2))
}
