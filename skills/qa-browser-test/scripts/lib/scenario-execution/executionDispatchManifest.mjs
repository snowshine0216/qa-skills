// skills/qa-browser-test/scripts/lib/scenario-execution/executionDispatchManifest.mjs
// Owns per-round lane/request assembly and manifest publication after selection.
// Authentication effects unwind to the outer execution owner before browser I/O.
import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { prepareRequiredLibraryDispatch } from '../browser-session/requiredLibraryDispatch.mjs'
import { join } from 'node:path'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { buildScenarioManifest, buildScenarioBatchManifest, loadExecBriefing } from './scenarioRunner.mjs'
import { buildExecutionRequests } from './executionRequests.mjs'
import { recordStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { ensureScreenshotStages } from '../unit-commit/screenshotDispatchPrep.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { publishExecutionManifest } from '../dispatch-control/executionManifestPublication.mjs'

async function ensureScenarioScreenshotStages(ctx, entries) {
  // Manifest preparation may create its declared route, but must never erase it:
  // classic orchestration resets/authenticates first and cleans at the mark boundary.
  await ensureScreenshotStages({
    sessionOwnerDir: ctx.sessionOwnerDir, runDir: ctx.runDir, kind: 'scenario',
    unitIds: entries.map((entry) => entry.scenario.id),
  })
}

/**
 * Pure: Stage 1 must have bound a strategy-test run before any unit can dispatch —
 * every dispatched prompt references it.
 */
export function assertStrategyTestRunDir(run) {
  if (!run.strategy_test_run_dir) {
    throw new Error('runExecution: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  }
}

/**
 * I/O: load the run-dir invariants.json (the QPO contract) that drives the Phase-2
 * prompt options. A MISSING file is the normal default-off case (→ null); a
 * PRESENT-but-corrupt or present-but-malformed file must fail loudly WITH the path,
 * not as a bare SyntaxError mid-stage or a silently disabled oracle downstream.
 * The contract is an array or `{ invariants: [...] }`.
 */
export async function loadInvariantsDoc(runDir) {
  const invariantsPath = join(runDir, 'invariants.json')
  const missing = Symbol('missing invariants document')
  let invariantsDoc
  try {
    invariantsDoc = await readJson(invariantsPath, missing)
  } catch (err) {
    throw new Error(`runExecution: invariants.json present but invalid JSON (${invariantsPath}): ${err.message}`)
  }
  if (invariantsDoc === missing) return null
  const valid = Array.isArray(invariantsDoc)
    || (invariantsDoc !== null && typeof invariantsDoc === 'object'
      && Array.isArray(invariantsDoc.invariants))
  if (!valid) {
    throw new Error(`runExecution: invariants.json has an invalid shape (${invariantsPath}): expected an array or { invariants: [...] }`)
  }
  return invariantsDoc
}

/**
 * I/O: parallel round — round-robin the batch across per-lane sessions; each
 * (re)dispatch is fenced into its own attempts/<gen>/ container (Plan-B). The
 * orchestrator runs the Stage-5.5 lane preflight and commits each unit with
 * --parallel true. Provision only as many lanes as there are scenarios in this
 * batch — a partial final batch must not make the preflight open idle browsers.
 */
async function buildParallelDispatch(ctx) {
  const { runDir, selected, laneCount } = ctx
  const effectiveLanes = Math.min(laneCount, selected.length)
  const laneSessions = laneSessionNames(runDir, hasRequiredLibraryPolicy(ctx.envInfo) ? 5 : effectiveLanes)
  const { entries } = await buildExecutionRequests({ run: ctx.run }, {
    runDir, envInfo: ctx.envInfo, invariantsDoc: ctx.invariantsDoc, briefingText: ctx.briefingText,
    selected, generationFor: ctx.generationFor, parallel: true, laneSessions,
    coverageManifest: ctx.coverageManifest,
    sessionOwnerDir: ctx.sessionOwnerDir,
  })
  await ensureScenarioScreenshotStages(ctx, entries)
  const manifest = buildScenarioBatchManifest(runDir, entries, { laneCount: effectiveLanes, laneSessions })
  await debugAppend(runDir, formatDebugEntry(nowIso(), 'execution:select-batch', {
    scenarioIds: selected.map((s) => s.id),
    laneCount: effectiveLanes,
    requestedLanes: laneCount,
    laneSessions,
  }))
  return { manifest, manifestPath: join(runDir, 'spawn_manifest_exec_batch.json') }
}

/**
 * I/O: serial round — single request and shared base session, with managed output
 * fenced into the request generation's attempt container.
 */
async function buildSerialDispatch(ctx) {
  const { runDir, selected, testable } = ctx
  const { entries } = await buildExecutionRequests({ run: ctx.run }, {
    runDir, envInfo: ctx.envInfo, invariantsDoc: ctx.invariantsDoc, briefingText: ctx.briefingText,
    selected, generationFor: ctx.generationFor, parallel: false,
    coverageManifest: ctx.coverageManifest,
    sessionOwnerDir: ctx.sessionOwnerDir,
  })
  const { scenario, prompt, promptOpts, generation } = entries[0]
  await ensureScenarioScreenshotStages(ctx, entries)
  const manifest = buildScenarioManifest(runDir, scenario, prompt, {
    generation,
    attemptScoped: true,
    sessionOwnerDir: entries[0].sessionOwnerDir,
  })
  await debugAppend(runDir, formatDebugEntry(nowIso(), 'execution:select', {
    scenarioId: scenario.id,
    position: testable.indexOf(scenario) + 1,
    c3Enabled: promptOpts.c3Enabled,
    boundInvariants: promptOpts.boundInvariants.length,
  }))
  return { manifest, manifestPath: join(runDir, `spawn_manifest_exec_${scenario.id}.json`) }
}

async function declareClassicDispatches(runDir, selected, manifest, manifestPath, sessionOwnerDir, commitClaim) {
  await recordStageDispatches(runDir, manifest.requests.map((request, index) => ({
    stage: 'execution',
    unit_kind: 'scenario',
    unit_id: selected[index].id,
    generation: request.generation,
    output_path: dispatchOf(request).args.output_file,
    session: dispatchOf(request).env.QA_BROWSER_PW_SESSION,
    parallel: request.parallel ?? manifest.parallel ?? false,
    lane_count: manifest.lane_count ?? 1,
    lane_session: request.lane_session ?? null,
    session_owner_dir: sessionOwnerDir,
    manifest_path: manifestPath,
    request_index: index,
    ...dispatchLedgerEvidence(runDir, request),
  })), { commitClaim })
}

/**
 * I/O: build and persist this round's spawn manifest; returns its path.
 *
 * NOTE — read this as the CURRENT state, not a promise. `run.preflight` is GONE: nothing ever
 * wrote it, and its consumers are retired (see ../browser-session/lanePreflight.mjs). This
 * comment used to claim a "LIVE preflight" populated both keys; it never did, for either.
 * `run.capture` was dead the same way and is now FED rather than retired: `ensureRunCapture`
 * (../defect-detection/captureProbe.mjs) probes the CLI once per run at execution-stage start
 * — and on prep-batch's own path — and persists the decision, so `c3Enabled` is true wherever
 * playwright-cli offers both DevTools capture verbs (0.1.8 does) and the C3 error-channel block
 * reaches the prompt. It was kept rather than retired because nothing else in the pipeline reads
 * the runtime console/network channels at all. `run.probes.c2Enabled` is a default-off master
 * switch, never a shared scenario feeder: derivePhase2PromptOpts selects P1/P2/P3 independently
 * from the current scenario after that switch permits them.
 *
 * Task 3 (checklist 3, A8): the exec_briefing.md template is loaded ONCE per stage
 * invocation (not per unit) — loadExecBriefing() is a real file read, and every
 * dispatched unit this round splices in the same template text, only the substituted
 * scratchDir differs. buildExecutionRequests creates every dispatched request's scratch
 * dir BEFORE returning, so it already exists by the time the executor reads the
 * briefing's "It already exists" claim.
 *
 * assertRequiredEnv runs BEFORE the write: every dispatched unit's prompt references
 * those credentials, so a missing one costs a lane, a browser and a login attempt per
 * unit to rediscover inside the subagent — and leaves lanes free to improvise instead.
 *
 * #374: writing this manifest emits NO scenario_start and clears NO staged evidence,
 * because emitting a manifest is not
 * a dispatch — the orchestrator may rebuild one (resume, reconcile, lane repack) without
 * ever spawning a subagent, and charging the retry budget for that let a scenario exhaust
 * its attempts having never run. The attempt is booked by `mark-scenario-dispatched
 * --attempt <request.generation>` immediately before the spawn;
 * runStageMarkDispatched.mjs is the sole writer of scenario_start.
 */
export async function prepareDispatchManifest({
  runDir, run, envInfo, invariantsDoc, selected, generationFor, laneCount, testable, env,
  coverageManifest, sessionOwnerDir = SESSION_OWNER_DIR, authenticate, runtimeConfig, authenticationBoundary, prepareProgress,
}) {
  const required = await prepareRequiredLibraryDispatch({ runDir, envInfo, laneCount, authenticate, runtimeConfig,
    runnableUnits: selected, sessionOwnerDir, authenticationBoundary,
    selectionIdentity: { selected, generations: selected.map((unit) => generationFor?.(unit.id)), coverageManifest } })
  await prepareProgress?.()
  const ctx = {
    runDir, run, envInfo: required?.envInfo ?? envInfo, invariantsDoc, selected, generationFor, laneCount, testable,
    briefingText: loadExecBriefing(), coverageManifest, sessionOwnerDir,
  }
  const { manifest, manifestPath } = laneCount > 1
    ? await buildParallelDispatch(ctx)
    : await buildSerialDispatch(ctx)

  assertRequiredEnv(manifest, env)
  await publishExecutionManifest({ runDir, manifestPath, manifest,
    unitIds: selected.map((unit) => unit.id), authentication: required?.authentication,
    record: (commitClaim) => declareClassicDispatches(runDir, selected, manifest, manifestPath, sessionOwnerDir, commitClaim) })
  return manifestPath
}
