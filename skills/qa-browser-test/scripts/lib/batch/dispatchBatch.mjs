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
//   (5) lane auth — parallel mode only; ensureLanesAuthed is invoked automatically, scoped
//       to only the lanes THIS round's pending requests actually use, and any failed lane
//       aborts the whole batch. serial/serial-fallback need no per-lane check.
//
// Idempotent: a request whose scenario_start already exists at its recorded generation is
// `already_dispatched` — skipped by EVERY check above (its own generation has moved on by
// now, so re-deriving its "current" prompt would legitimately hash-mismatch; that is not
// staleness, it is simply already-done work) — and never re-booked (eventsLogger's own
// `kind::stage::attempt::id` dedupe is the second line of defense, this is the first).
//
//   Lane is FROZEN at prep, dispatch consumes it verbatim. Every pending request's lane
//   session was already decided by prep-batch (buildExecutionRequests's round-robin over
//   the lanes selected AT THAT TIME) and stored as `r.lane`. dispatch must never recompute
//   a lane/session assignment from `pending.length` — that count SHRINKS across a partial
//   replay (some units already booked in an earlier crashed round), and re-running the
//   round-robin over fewer lanes reassigns a DIFFERENT lane/account to a still-pending unit
//   than the one a human reviewed at prep time, silently colliding with whatever lane an
//   already-in-flight unit is using. `entry.laneSession` as computed fresh by
//   buildExecutionRequests is therefore never trusted for dispatch — only `r.lane` is. As
//   defense-in-depth, `assertPendingLanesConsistent` (below) asserts the stored lanes are
//   still internally consistent (a real lane session for this laneCount, and distinct
//   across every request THIS round is about to dispatch concurrently) before any of them
//   is trusted, throwing PREPARED_BATCH_STALE on a self-inconsistent record.
//
//   Manifest-FIRST, then book (reversible-part-first). The launch manifest is written
//   BEFORE the markUnitDispatched booking loop runs — the manifest is cheap/re-derivable
//   (it is rebuilt from the frozen prepared_batch.json + current disk state every time),
//   while booking spends a real, irreversible attempt against the ~5-failed-login MSTR
//   lockout budget. Reversible-first means a crash in the gap between the two leaves, at
//   worst, a manifest with nothing booked yet — trivially safe to re-derive on retry —
//   never a booked attempt with no manifest on disk to actually launch it.
// Lane auth (assertLanesAuthedIfParallel) is scoped to the DISTINCT lanes `pending` is
// actually about to dispatch on this round, never the full configured laneCount — a partial
// replay must not re-spend a real login attempt against every lane's account when only a
// subset is still pending.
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
import { resolveLaneAccounts, formatLaneFallbackWarning } from '../browser-session/laneAuth.mjs'
import { ensureLanesAuthed } from '../browser-session/ensureLanesAuthed.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { markUnitDispatched } from '../unit-commit/runStageMarkDispatched.mjs'
import {
  attemptResultPath, attemptScratchDir,
} from '../unit-commit/unitContainer.mjs'
import { hasV2Signal, assertV2ManifestPresence } from '../coverage-contract/v2ManifestGuard.mjs'
import { buildEligibilityInputs } from '../coverage-contract/eligibilityInputs.mjs'
import { buildExecutionRequests } from '../scenario-execution/executionRequests.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
import { validatePreparedBatch } from './preparedBatch.mjs'
import {
  recordBooking, readBookingLedger, bookedNotLaunched, manifestUnitIds, manifestRequestFor,
} from './bookingLedger.mjs'
import { prepareScreenshotStages } from '../unit-commit/screenshotDispatchPrep.mjs'
import { resolvePinnedSessionOwnerDir } from '../browser-session/sessionOwnerDir.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { advanceAllDispatchLifecycles } from '../dispatch-control/aggregateDispatchLifecycle.mjs'
import { dispatchAggregateForClaim, underDispatchAdvanceLock } from '../dispatch-control/dispatchAdvanceLock.mjs'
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
function requestOutputPath(runDir, unitId, generation) {
  return attemptResultPath(runDir, 'scenario', unitId, generation)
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

function isCommitted(events, unitId) {
  return events.some((e) => e.kind === 'scenario_end' && e.stage === 'execution' && e.scenario_id === unitId)
}
/**
 * Pure: CRITICAL 1 — a non-parallel batch may hold AT MOST ONE request.
 *
 * `serial` and `serial-fallback` both dispatch on the single shared QA_LIBRARY_DEFAULT_USER
 * account; a wider record would fan N concurrent subagents onto that one account, which
 * SKILL.md prohibits outright (observed as contamination in BCIN-8324). prep-batch now
 * narrows the selection itself, so reaching here means a hand-edited record or one prepared
 * by a pre-fix build — either way it is never safe to book. Checked against the WHOLE record,
 * not just the pending subset: a record that fans out is defective regardless of how much of
 * it happens to be still pending.
 */
function assertNoNonParallelFanout(record) {
  if (record.lane_mode === 'parallel' || record.requests.length <= 1) return
  const err = new Error(
    `SERIAL_FALLBACK_FANOUT: lane_mode "${record.lane_mode}" dispatches on ONE shared account, ` +
    `but this prepared batch holds ${record.requests.length} requests ` +
    `(${record.requests.map((r) => r.unit_id).join(', ')}). Booking them would run that many ` +
    `concurrent logins against a single account. Re-run prep-batch, or give every lane its own ` +
    `QA_LANE_<k>_USER/QA_LANE_<k>_PASS to dispatch in real parallel.`
  )
  err.code = 'SERIAL_FALLBACK_FANOUT'
  err.lane_mode = record.lane_mode
  throw err
}

/**
 * Announce a lane-account fallback from THIS verb (CRITICAL 1). The guard below skips lane
 * auth for a non-parallel batch on the grounds that "resolveLaneAccounts already forced that
 * fallback loud at prep time" — it did not: formatLaneFallbackWarning's only caller was
 * inside ensureLanesAuthed, the very function being skipped, so nothing was ever printed.
 * dispatch-batch is also a standalone verb an operator can run without prep-batch in the same
 * shell, so it must say this for itself.
 */
function warnOnLaneFallback(envConfig, laneCount) {
  const decision = resolveLaneAccounts(envConfig, laneCount)
  if (decision.mode === 'serial-fallback') console.warn(formatLaneFallbackWarning(decision.reason))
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
function assertPathsAttemptCorrect(runDir, pending) {
  for (const r of pending) {
    if (requestOutputPath(runDir, r.unit_id, r.generation) !== r.output_path) {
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
// It rebuilds on each unit's STORED, prep-frozen lane (`laneSessionFor`), never a fresh
// round-robin — CRITICAL-1: that recompute derives from `pending.length`, which shrinks on a
// partial replay. Supplying it BEFORE the rebuild is load-bearing now that the lane is named
// inside the prompt TEXT: the wrong one hash-mismatches prep's frozen prompt_sha256.
async function revalidatePrompts({
  runDir, run, envInfo, invariantsDoc, scenarios, pending, generationFor, parallel, coverageManifest, sessionOwnerDir,
}) {
  const selected = pending.map((r) => {
    const scenario = scenarios.find((s) => s.id === r.unit_id)
    if (!scenario) throw staleError(`unit ${r.unit_id} is no longer testable (committed, removed, or re-scoped since prep)`)
    return scenario
  })
  const briefingText = loadExecBriefing()
  const { entries } = await buildExecutionRequests({ run }, {
    runDir, envInfo, invariantsDoc, briefingText, selected, generationFor, parallel,
    laneSessionFor: (_unitId, i) => pending[i].lane ?? undefined, coverageManifest, sessionOwnerDir,
  })
  pending.forEach((r, i) => {
    const entry = entries[i]
    if (entry.generation !== r.generation || sha256Bytes(entry.prompt) !== r.prompt_sha256) {
      throw staleError(`prompt drifted for ${r.unit_id} since prep-batch — run state changed`)
    }
  })
  return entries
}

/**
 * I/O (existsSync only): CRITICAL 2 follow-through — refuse to book a fresh attempt for a
 * unit that already has a FINISHED but never-committed attempt at a lower generation.
 *
 * prep-batch's BATCH_IN_FLIGHT guard reads the prepared batch on disk, so it cannot see an
 * in-flight attempt whose record was deleted (or that predates the guard); the systemic root
 * cause — evaluateUnitEligibility has no in-flight/uncommitted-dispatch guard, legacy path
 * included — is upstream of this module. So this is the last line: an uncommitted
 * attempts/<g>/result.json below the recorded generation means a real, finished result is
 * sitting on disk unharvested, and booking over it spends a second irreversible attempt (and
 * a second real login) while guaranteeing commit-batch will later discard that result as
 * `stale_generation`.
 *
 * Scoped to units with NO scenario_end at all: a commit is once-ever, so a legitimate
 * retry-after-commit (whose promoted attempt file may still be on disk) is never caught here.
 * Serial mode needs no equivalent check — a serial result lands at the CANONICAL path, which
 * reconcileFromDisk folds into task.json, making the unit terminal and thus never selected.
 */
function assertNoUncommittedPriorAttempt(runDir, events, pending) {
  const priorGenerations = (generation) => Array.from({ length: generation - 1 }, (_, i) => i + 1)
  const offenders = pending.filter((r) => !isCommitted(events, r.unit_id) && priorGenerations(r.generation)
    .some((g) => existsSync(attemptResultPath(runDir, 'scenario', r.unit_id, g))))
  if (offenders.length === 0) return
  const err = new Error(
    `UNCOMMITTED_PRIOR_ATTEMPT: ${offenders.map((r) => r.unit_id).join(', ')} already have a finished ` +
    `but uncommitted result at an earlier generation. Booking again would spend a second irreversible ` +
    `attempt (and a second real login) and leave the existing result to be discarded as stale_generation. ` +
    `Run commit-batch to harvest it, then re-run prep-batch.`
  )
  err.code = 'UNCOMMITTED_PRIOR_ATTEMPT'
  err.units = offenders.map((r) => r.unit_id)
  throw err
}

function assertPendingEligible(pending, entries, evaluate) {
  pending.forEach((r, i) => {
    const result = evaluate(entries[i].scenario)
    if (!result.eligible) {
      throw staleError(`unit ${r.unit_id} is no longer eligible (${result.reason.code}) — it may have committed or regressed a dependency since prep`)
    }
  })
}

// Pure: this run's full menu of possible lane session names, 1-indexed (the session at
// array index k-1 is lane number k). Both the lane-consistency check and lane-auth scoping
// below map a request's stored SESSION NAME back to a lane NUMBER by matching against this
// same menu — the identical deterministic derivation prep itself used (sessionName.mjs).
function laneMenu(runDir, laneCount) {
  return laneSessionNames(runDir, laneCount)
}

// Pure: the distinct stored lane session names among `requests`, in first-seen order —
// "the lanes actually about to be dispatched" this round. Feeds both the launch manifest's
// informational lane_count/lane_sessions fields and the lane-auth scoping fix below, so
// dispatch never reports/authenticates a lane wider than what THIS round really uses.
function distinctLaneSessions(requests) {
  const seen = []
  for (const r of requests) {
    if (r.lane && !seen.includes(r.lane)) seen.push(r.lane)
  }
  return seen
}

// Pure: map a set of lane SESSION NAMES back to their 1-based lane NUMBERS via this run's
// laneMenu.
function laneNumbersForSessions(runDir, laneCount, sessions) {
  const wanted = new Set(sessions)
  return laneMenu(runDir, laneCount).reduce((acc, session, i) => (wanted.has(session) ? [...acc, i + 1] : acc), [])
}

// CRITICAL-1 defense-in-depth: assert every PENDING request's stored `lane` is internally
// consistent with the record BEFORE any of it is trusted for dispatch —
//   (a) it names a real lane session for this run's laneCount (never a stray/tampered
//       string), and
//   (b) no two requests being dispatched in THIS round share a lane — prep's own
//       round-robin already guaranteed distinctness across whatever it selected together;
//       two pending requests sharing a lane would mean two subagents fighting over one
//       playwright-cli session concurrently.
// Throws PREPARED_BATCH_STALE — the lane is never silently dropped, coerced, or reassigned.
function assertPendingLanesConsistent(runDir, laneCount, pending, parallel) {
  if (!parallel) return
  const validSessions = new Set(laneMenu(runDir, laneCount))
  const seen = new Set()
  for (const r of pending) {
    // A parallel-mode pending request with no stored lane is itself the defect: it would
    // be excluded from the per-lane auth set and dispatch on an unauthenticated
    // `laneSession: undefined` — the exact "lane free to improvise" hole this exists to
    // close. Reject it, never skip it.
    if (r.lane === null || r.lane === undefined) {
      throw staleError(`unit ${r.unit_id} has no stored lane in a parallel-mode batch — prep must assign every parallel request a lane`)
    }
    if (!validSessions.has(r.lane)) {
      throw staleError(`unit ${r.unit_id}'s stored lane "${r.lane}" is not a valid lane session for this run's laneCount (${laneCount})`)
    }
    if (seen.has(r.lane)) {
      throw staleError(`stored lane "${r.lane}" is assigned to more than one currently-pending request — prep's distinct-per-slot guarantee no longer holds`)
    }
    seen.add(r.lane)
  }
}

// I/O: parallel-mode lane auth only. A non-parallel batch is now provably a SINGLE request
// on the shared default account (assertNoNonParallelFanout above rejects anything wider, and
// warnOnLaneFallback has already announced the fallback), so there is no per-lane credential
// set to check here.
//
// Only lanes pending this round are authenticated; partial replay must not spend a login
// attempt against idle lanes because each attempt spends the shared lockout budget.
async function assertLanesAuthedIfParallel({ record, runDir, laneCount, ensureAuth, pendingLaneSessions, envConfig, sessionOwnerDir }) {
  if (record.lane_mode !== 'parallel') return
  const onlyLanes = laneNumbersForSessions(runDir, laneCount, pendingLaneSessions)
  const result = await ensureAuth({ runDir, envInfo: envConfig, lanes: laneCount, onlyLanes, sessionOwnerDir })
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
// asserting every declared credential is present BEFORE anything is booked. `entries[i]
// .laneSession` must already be each request's STORED, prep-frozen `r.lane` (CRITICAL-1
// fix) — this function performs no lane derivation of its own; `laneSessions` here is
// purely the informational set for the manifest's own lane_count/lane_sessions fields.
function buildLaunchManifest(runDir, entries, { parallel, laneSessions }) {
  if (parallel) {
    const manifest = buildScenarioBatchManifest(runDir, entries, { laneCount: laneSessions.length, laneSessions })
    return { manifest, manifestPath: join(runDir, 'spawn_manifest_exec_batch.json') }
  }
  const { scenario, prompt, generation } = entries[0]
  const manifest = buildScenarioManifest(runDir, scenario, prompt, { generation, attemptScoped: true, sessionOwnerDir: entries[0].sessionOwnerDir })
  return { manifest, manifestPath: join(runDir, `spawn_manifest_exec_${scenario.id}.json`) }
}

// I/O: which of this batch's units currently have a launch request on disk. The parallel
// batch manifest lives at one fixed path and is REWRITTEN (narrower) by every replay, which
// is exactly how a booked-but-unspawned unit loses its prompt; the serial shape is one file
// per unit and is never narrowed. Used only to classify `booked_not_launched` — never to
// decide what to book.
async function readLaunchedUnitIds(runDir, requests, parallel) {
  if (parallel) {
    return new Set(manifestUnitIds(await readJson(join(runDir, 'spawn_manifest_exec_batch.json'), null)))
  }
  const perUnit = await Promise.all(requests.map(
    (r) => readJson(join(runDir, `spawn_manifest_exec_${r.unit_id}.json`), null),
  ))
  return new Set(perUnit.flatMap(manifestUnitIds))
}

/**
 * IMPORTANT 3: book every pending request, recording each booking in the sibling ledger
 * FIRST so a crash inside markUnitDispatched can never leave a spent attempt with no
 * launchable artifact on disk (see bookingLedger.mjs for why the order is not reversed).
 */
async function bookPendingRequests({
  runDir, pending, manifest, manifestPath, batchHash, markDispatched,
  dispatchAdvanceClaim, aggregateDispatchOutcome,
}) {
  for (const r of pending) {
    await recordBooking(runDir, {
      unit_id: r.unit_id, generation: r.generation, lane: r.lane ?? null,
      batch_hash: batchHash,
      manifest_path: manifestPath,
      launch_request: manifestRequestFor(manifest, r.unit_id),
      request_index: manifest.requests.indexOf(manifestRequestFor(manifest, r.unit_id)),
      ...dispatchLedgerEvidence(runDir, manifestRequestFor(manifest, r.unit_id)),
    })
    await markDispatched({
      runDir, kind: 'scenario', unitId: r.unit_id,
      subagent: 'qa-scenario-executor', manifestPath, attempt: r.generation,
      outputPath: r.output_path, dispatchAdvanceClaim, aggregateDispatchOutcome,
    })
  }
}
/**
 * I/O: booked attempts with no launch request in the manifest currently on disk and no
 * commit — "booked, never launched", which `already_dispatched` alone cannot distinguish
 * from "spawned and running". Committed units are excluded: their ledger entries are simply
 * finished history.
 */
async function resolveBookedNotLaunched({ runDir, events, launchedUnitIds }) {
  const entries = await readBookingLedger(runDir)
  const committedUnitIds = new Set(entries.map((e) => e.unit_id).filter((id) => isCommitted(events, id)))
  return bookedNotLaunched(entries, { launchedUnitIds, committedUnitIds })
}
async function enterDispatchBoundary(input) {
  const { runDir } = input
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('dispatchBatch: runDir must be a non-empty string')
  }
  let lockHeld = false
  const claimed = await underDispatchAdvanceLock(runDir, input.dispatchAdvanceClaim, (claim) => {
    if (input.dispatchAdvanceClaim !== claim) {
      return dispatchBatch({ ...input, dispatchAdvanceClaim: claim })
    }
    lockHeld = true
  })
  if (!lockHeld) return { proceed: false, result: claimed }
  const advance = input.advanceDispatchFences ?? advanceAllDispatchLifecycles
  const aggregate = await dispatchAggregateForClaim(runDir, input.dispatchAdvanceClaim,
    input.aggregateDispatchOutcome, () => advance({ runDir, sessionOwnerDir: input.sessionOwnerDir }))
  if ((aggregate.termination_required ?? []).length === 0) return { proceed: true, aggregate }
  return { proceed: false, result: {
    manifest_path: null, dispatched: [], already_dispatched: [],
    termination_required: aggregate.termination_required,
  } }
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
 * @param {typeof markUnitDispatched} [input.markDispatched] - injectable for tests.
 * @returns {Promise<{ batch_hash: string, manifest_path: string|null, dispatched: string[], already_dispatched: string[] }>}
 */
export async function dispatchBatch(input = {}) {
  const boundary = await enterDispatchBoundary(input)
  if (!boundary.proceed) return boundary.result
  const {
    runDir,
    ensureAuth = ensureLanesAuthed, markDispatched = markUnitDispatched,
    sessionOwnerDir, clearStagedScreenshots,
  } = input
  const { record } = await loadPreparedBatchOrThrow(runDir)
  const effectiveSessionOwnerDir = resolvePinnedSessionOwnerDir({ persistedSessionOwnerDir: record.session_owner_dir,
    suppliedSessionOwnerDir: sessionOwnerDir, caller: 'dispatchBatch prepared batch' })
  // ONE merged env (env + .env, env wins) for the lane count, the lane-account decision, and
  // lane auth — IMPORTANT 4: the lane COUNT used to come from process.env while the
  // credentials came from the merged config, and run.sh's batch verbs exit before sourcing
  // the parsed env exports, so `.env` never reached process.env here at all.
  const envConfig = mergeConfig(process.env, loadDotenv())
  const laneCount = resolveLaneCount(envConfig)
  // CRITICAL 1: say it out loud, then refuse to fan a shared account across lanes. Both run
  // BEFORE any staleness check so an operator sees the real cause, not a derived symptom.
  warnOnLaneFallback(envConfig, laneCount)
  assertNoNonParallelFanout(record)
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

  // The path shape is FROZEN with the batch: `parallel` is read back off the record's own
  // lane_mode rather than recomputed from the live lane count, so prep and dispatch can never
  // disagree about whether a request lands at attempts/<gen>/result.json or the canonical
  // path. A lane-count change since prep still surfaces — as PREPARED_BATCH_STALE from the
  // stored-lane consistency check below, which is the honest diagnosis.
  const parallel = record.lane_mode === 'parallel'

  if (pending.length === 0) {
    return {
      batch_hash: record.batch_hash, manifest_path: null,
      dispatched: [], already_dispatched: alreadyDispatched.map((r) => r.unit_id),
      booked_not_launched: await resolveBookedNotLaunched({
        runDir, events, launchedUnitIds: await readLaunchedUnitIds(runDir, record.requests, parallel),
      }),
    }
  }

  const { generationFor, evaluate } = await buildEligibilityInputs({ task, runDir, coverageManifest })

  // (3) BEFORE (2): path attempt-correctness + existence must be checked before any
  // rebuild, since the rebuild itself would silently recreate a missing scratch dir.
  assertPathsAttemptCorrect(runDir, pending)
  // CRITICAL-1 defense-in-depth: the stored lanes must still be internally consistent
  // (valid + distinct-per-concurrent-slot) before any of them is trusted below.
  assertPendingLanesConsistent(runDir, laneCount, pending, parallel)
  // (2): rebuild every pending request's prompt and recompute its sha256. It rebuilds on each
  // request's own stored `r.lane`, never a fresh round-robin — see revalidatePrompts's header.
  const entries = await revalidatePrompts({
    runDir, run, envInfo, invariantsDoc, scenarios, pending, generationFor, parallel, coverageManifest,
    sessionOwnerDir: effectiveSessionOwnerDir,
  })
  // (4): eligibility — the check that catches an already-committed/regressed unit even
  // when its rebuilt prompt happened to hash-match.
  assertPendingEligible(pending, entries, evaluate)
  // (4b) CRITICAL 2 follow-through: an otherwise-eligible unit whose earlier attempt finished
  // but was never harvested must not have a second attempt booked on top of it.
  assertNoUncommittedPriorAttempt(runDir, events, pending)

  // CRITICAL-1 fix: freeze each entry's lane session to the STORED, prep-time-frozen
  // `r.lane` verbatim — never recomputed from `pending.length`. A partial replay (some
  // units already booked) must dispatch each remaining unit on its ORIGINAL prep-time
  // lane/account — restating what the rebuild got; a divergence is loud (buildLaunchManifest).
  const dispatchEntries = entries.map((entry, i) => ({ ...entry, laneSession: pending[i].lane ?? undefined }))
  const pendingLaneSessions = parallel ? distinctLaneSessions(pending) : []
  // (5): lane auth, parallel mode only — scoped to the lanes actually pending this round.
  await assertLanesAuthedIfParallel({ record, runDir, laneCount, ensureAuth, pendingLaneSessions,
    envConfig, sessionOwnerDir: effectiveSessionOwnerDir })
  await prepareScreenshotStages({ sessionOwnerDir: effectiveSessionOwnerDir, runDir, kind: 'scenario',
    unitIds: dispatchEntries.map((entry) => entry.scenario.id), clearScreenshots: clearStagedScreenshots })
  // ALL validations passed — this is the only place scenario_start/spawn get booked.
  const { manifest, manifestPath } = buildLaunchManifest(runDir, dispatchEntries, {
    parallel, laneSessions: pendingLaneSessions,
  })
  assertRequiredEnv(manifest, process.env)

  // CRITICAL-2 fix: write the manifest FIRST — cheap, reversible, re-derivable from the
  // frozen prepared_batch.json plus current disk state — THEN book each request's
  // scenario_start/spawn, which spends a real, irreversible attempt against the
  // ~5-failed-login MSTR lockout budget. Reversible-part-first: a crash in the gap between
  // these two steps now leaves, at worst, a manifest with nothing booked yet (harmless —
  // a retry just re-derives and re-writes an identical manifest, then books normally),
  // never a booked attempt with no manifest on disk to actually launch it.
  //
  // DEVIATES from a literal "book, then write manifest" reading of the brief — that
  // ordering is the bug this fixes, not the intended contract. Booking is the irreversible
  // step; the manifest is the reversible one. Reversible-first is the correct crash-safety
  // ordering, so this writes the manifest BEFORE booking.
  //
  // IMPORTANT 3: that ordering only covers a crash BEFORE the first booking. A crash BETWEEN
  // bookings is covered by the per-booking ledger inside bookPendingRequests, because this
  // manifest write is exactly what narrows away an earlier round's still-booked unit.
  await writeJson(manifestPath, manifest)
  await bookPendingRequests({
    runDir, pending, manifest, manifestPath, batchHash: record.batch_hash, markDispatched,
    dispatchAdvanceClaim: input.dispatchAdvanceClaim,
    aggregateDispatchOutcome: boundary.aggregate,
  })

  return {
    batch_hash: record.batch_hash,
    manifest_path: manifestPath,
    dispatched: pending.map((r) => r.unit_id),
    already_dispatched: alreadyDispatched.map((r) => r.unit_id),
    booked_not_launched: await resolveBookedNotLaunched({
      runDir, events, launchedUnitIds: new Set(manifestUnitIds(manifest)),
    }),
  }
}

/**
 * CLI adapter for runStage.mjs's `dispatch-batch <runDir>` sub-verb. Prints the outcome
 * summary — never a prompt body. Exits 0 on a successful dispatch (including an
 * all-already-dispatched idempotent replay), 2 on any typed/thrown failure.
 */
export async function runDispatchBatchCli({ runDir, sessionOwnerDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    console.error('Usage: runStage.mjs dispatch-batch <runDir>')
    process.exit(1)
    return
  }
  let result
  try {
    result = await dispatchBatch({ runDir, sessionOwnerDir })
  } catch (err) {
    console.error(`dispatch-batch: ${err.message}`)
    process.exit(2)
    return
  }
  console.log(JSON.stringify(result, null, 2))
}
