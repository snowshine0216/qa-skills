import { hasRequiredLibraryPolicy } from '../environment/libraryExecutionPolicy.mjs'
import { mergeConfig, loadDotenv } from '../../../../../lib/env.mjs'
import { join } from 'node:path'
import { nowIso, readJson, writeJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { loadV3Runtime, ingestV3Results, collectV3FeedbackAttempts, syncV3TaskScenarios, v3Completion, appliedGateWaivers } from './v3ExecutionRuntime.mjs'
import { selectV3Runnable, exhaustedUnitMessage } from './v3RunnableSelection.mjs'
import { assertV3RunMayComplete, formatAppliedWaiver } from './v3CompletionGates.mjs'
import { classifyIdleDispatch, deadlockMessage, awaitingInflightMessage } from './v3IdleDispatch.mjs'
import { lastProgressOrSpawnAt } from './schedulerWaitReason.mjs'
import { persistClassifiedWait, persistIdleWait, persistTerminationWait } from './schedulerWaitPersist.mjs'
import { deriveUnitStatuses } from './statusAggregate.mjs'
import { readGateWaiver } from './gateWaiver.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { buildFeedbackResults, writeFeedbackResults } from './feedbackRecorder.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildScenarioManifest, buildScenarioBatchManifest } from '../scenario-execution/scenarioRunner.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { saveState, beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { recordGateOutcome } from '../trace/gateTrace.mjs'
import { eventsForView } from './scopedJournal.mjs'
import { projectScenariosToScope, resolveExecutionScope, resolveFrozenScenarioExpression, scopeV3Runtime } from '../scenario-execution/executionScope.mjs'
import { prepareV3InventoryLaneDispatch } from './v3InventoryLaneDispatch.mjs'
import { planV3PoolLaunches, resolveV3LaneLimit } from './v3PoolSelection.mjs'
import { laneAccountsFromAuth } from './producerAccount.mjs'
import { readStageDispatches, recordStageDispatches } from '../dispatch-control/stageDispatchLedger.mjs'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { SESSION_OWNER_DIR } from '../browser-session/sessionOwnerDir.mjs'
import { ensureScreenshotStages } from '../unit-commit/screenshotDispatchPrep.mjs'
import { dispatchLedgerEvidence } from '../dispatch-control/dispatchRequestIdentity.mjs'
import { v3DispatchEntries } from './v3DispatchEntries.mjs'
import { applyV3ProvenAbsences } from './v3ProvenAbsenceDisposition.mjs'
import { readCommittedExecutionPolicy } from '../execution-control/policyRepository.mjs'
import { filterUnitsByScopedAdmission } from '../execution-control/scopedAdmission.mjs'
import { applyV3ScopedAdmission } from '../execution-control/v3Recovery.mjs'
import { runAfterLifecycleEffects } from '../dispatch-control/lifecycleEffectBoundary.mjs'
export { resolveV3LaneLimit, selectV3PoolLaunches } from './v3PoolSelection.mjs'
export { v3DispatchEntries, applyV3ProvenAbsences }
function accountForEntry(entry, lanePreparation) {
  const username = entry.laneSession
    ? lanePreparation.authentication?.lanes?.find((lane) => lane.session === entry.laneSession)?.user
    : lanePreparation.envInfo.QA_LIBRARY_DEFAULT_USER
  if (typeof username !== 'string' || username.trim() === '') {
    throw new Error(`coverage-contract v3 dispatch ${entry.scenario.id} is missing authenticated account identity`)
  }
  return username
}
async function recordV3Dispatches(runDir, entries, manifest, manifestPath, parallel, lanePreparation) {
  await recordStageDispatches(runDir, manifest.requests.map((request, index) => ({
    stage: 'execution_v3', unit_kind: 'scenario', unit_id: entries[index].scenario.id,
    generation: entries[index].generation, output_path: dispatchOf(request).args.output_file,
    session: dispatchOf(request).env.QA_BROWSER_PW_SESSION,
    account_username: accountForEntry(entries[index], lanePreparation), parallel,
    session_owner_dir: entries[index].sessionOwnerDir, manifest_path: manifestPath,
    request_index: index, ...dispatchLedgerEvidence(runDir, request),
  })))
}
async function emitV3ExecutionManifest(state, opts, task, run, selected, envInfo, events, frozenManifest) {
  const requestedLanes = resolveV3LaneLimit({ ...mergeConfig(process.env, loadDotenv()), ...envInfo })
  const now = opts.now ?? nowIso()
  const dispatches = await readStageDispatches(opts.runDir, 'execution_v3')
  const pool = planV3PoolLaunches({
    runDir: opts.runDir, selected, scenarios: task.scenarios, events, dispatches, laneLimit: requestedLanes,
    manifest: frozenManifest, envInfo,
    laneAccounts: laneAccountsFromAuth(await readJson(join(opts.runDir, 'lane_auth.json'), null)),
    last_progress_or_spawn_at: lastProgressOrSpawnAt(events), now,
  })
  await persistClassifiedWait(opts.runDir, pool.wait, now)
  if (pool.launches.length === 0) return { ...state, task, run }
  const lanePreparation = await prepareV3InventoryLaneDispatch({
    runDir: opts.runDir,
    envInfo,
    requestedLanes,
    selectedUnits: pool.inventoryUnits,
    reservations: pool.reservations,
    ...(pool.laneNumbers ? { onlyLanes: pool.laneNumbers } : {}),
    sessionOwnerDir: opts.sessionOwnerDir ?? SESSION_OWNER_DIR,
  })
  const laneCount = lanePreparation.laneCount
  const batch = pool.launches.slice(0, laneCount)
  const parallel = hasRequiredLibraryPolicy(envInfo) || pool.laneSessions !== null || batch.length > 1
  const laneSessions = parallel
    ? (pool.laneSessions ?? laneSessionNames(opts.runDir, batch.length)).slice(0, batch.length)
    : null
  const sessionOwnerDir = opts.sessionOwnerDir ?? SESSION_OWNER_DIR
  const executionControl = await readCommittedExecutionPolicy(opts.runDir)
  const entries = v3DispatchEntries(batch, lanePreparation.envInfo, run,
    { ...opts, executionControl, coverageManifest: frozenManifest }, events, laneSessions)
  const manifest = parallel
    ? buildScenarioBatchManifest(opts.runDir, entries, { laneCount: entries.length, laneSessions })
    : buildScenarioManifest(opts.runDir, entries[0].scenario, entries[0].prompt, {
      generation: entries[0].generation,
      attemptScoped: true,
      sessionOwnerDir,
    })
  const manifestPath = parallel
    ? join(opts.runDir, 'spawn_manifest_exec_batch.json')
    : join(opts.runDir, `spawn_manifest_exec_${entries[0].scenario.id}.json`)
  assertRequiredEnv(manifest, process.env)
  await ensureScreenshotStages({ sessionOwnerDir, runDir: opts.runDir, kind: 'scenario',
    unitIds: entries.map((entry) => entry.scenario.id) })
  await recordV3Dispatches(opts.runDir, entries, manifest, manifestPath, parallel, lanePreparation)
  await writeJson(manifestPath, manifest)
  await saveState({ ...state, task, run })
  throw spawnSignal(manifestPath)
}
async function prepareScopedRuntime({ state, opts, frozenManifest, runtime }) {
  const expression = resolveFrozenScenarioExpression(
    state.task.flags?.scenario_filter, opts.scenarioFilter,
  )
  const scope = await resolveExecutionScope({
    runDir: opts.runDir, expression,
    candidates: runtime.view.units.map((unit) => ({ id: unit.unit_id, priority: unit.priority })),
    sourceDigest: frozenManifest.content_hash ?? null,
  })
  const ingested = await ingestV3Results(opts.runDir, scopeV3Runtime(runtime, scope))
  const synced = syncV3TaskScenarios(state.task.scenarios, ingested)
  return { scope, runtime: ingested, scenarios: projectScenariosToScope(synced, scope) }
}
async function completeV3Execution({ state, opts, frozenManifest, runtime, stagedTask, stagedRun }) {
  const gateWaiver = await readGateWaiver(opts.runDir)
  const completion = v3Completion(runtime, gateWaiver)
  const manualRequired = completion.aggregate.counts.manual_required
  await recordGateOutcome(opts.runDir, {
    stage: 'execution', gate: 'manual_gate_completion', verdict: manualRequired > 0 ? 'fail' : 'pass',
    violations: manualRequired > 0 ? [`${manualRequired} manual_required unit(s) remain unresolved`] : [],
  })
  await recordGateOutcome(opts.runDir, {
    stage: 'execution', gate: 'run_accounting', verdict: completion.gates.ok ? 'pass' : 'fail',
    violations: completion.gates.failures,
  })
  assertV3RunMayComplete(completion)
  const appliedWaivers = appliedGateWaivers(gateWaiver, completion.gates)
  for (const waiver of appliedWaivers) console.log(formatAppliedWaiver(waiver))
  const attemptsByProbe = await collectV3FeedbackAttempts(opts.runDir, runtime.view)
  await writeFeedbackResults(opts.runDir, buildFeedbackResults({ contract: frozenManifest, attemptsByProbe }))
  await writeJsonAtomic(join(opts.runDir, 'coverage_v3_metrics.json'), {
    ...completion.metrics, gate_waivers: appliedWaivers,
  })
  const completed = await finishStageWithEvent(stagedTask, stagedRun, 'execution', { runDir: opts.runDir })
  return { ...state, task: completed.task, run: completed.run }
}
async function runV3ExecutionClaimed(state, opts, frozenManifest) {
  const { run } = state
  const lifecycle = opts.aggregateDispatchOutcome
  if (!lifecycle) throw new Error('DISPATCH_LIFECYCLE_AGGREGATE_REQUIRED')
  if ((lifecycle.termination_required ?? []).length > 0) {
    await persistTerminationWait(opts.runDir, { now: opts.now })
    return state
  }
  let runtime = await loadV3Runtime(opts.runDir, frozenManifest)
  const prepared = await prepareScopedRuntime({ state, opts, frozenManifest, runtime })
  runtime = prepared.runtime
  const { scope, scenarios } = prepared
  const updatedTask = { ...state.task, scenarios }
  const scopedRun = { ...run, execution_scope: scope }
  const started = await beginStageWithEvent(updatedTask, scopedRun, 'execution', { runDir: opts.runDir })
  let { task: stagedTask, run: stagedRun } = started
  if (runtime.document.paused) throw new Error('coverage-contract v3 execution is paused by an auth/environment/build-health failure')
  const events = await readEvents(opts.runDir)
  const selected = selectV3Runnable(scenarios, runtime, { ...opts, scenarioFilter: null }, events)
  let { runnable } = selected
  const controlled = await applyV3ScopedAdmission({ runDir: opts.runDir, runnable, state,
    stagedTask, stagedRun, filter: filterUnitsByScopedAdmission, save: saveState })
  if (controlled.pausedState) return controlled.pausedState; runnable = controlled.runnable
  const { exhausted } = selected
  if (runnable.length > 0) {
    const disposition = await applyV3ProvenAbsences({
      runDir: opts.runDir, task: stagedTask, runnable, runtime, events,
    })
    runtime = disposition.runtime
    stagedTask = disposition.task
    runnable = disposition.runnable
  }
  if (runnable.length > 0) {
    await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'execution' })
    const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})
    return emitV3ExecutionManifest(state, opts, stagedTask, stagedRun, runnable, envInfo, events, frozenManifest)
  }
  if (exhausted.length > 0) throw new Error(exhaustedUnitMessage(exhausted))
  const idle = classifyIdleDispatch(
    runtime.view, deriveUnitStatuses(runtime.view, eventsForView(runtime.view, runtime.document.events)),
  )
  await persistIdleWait(opts.runDir, idle, { events, now: opts.now })
  if (idle.kind === 'awaiting-inflight') {
    console.log(awaitingInflightMessage(idle.units))
    return { ...state, task: stagedTask, run: stagedRun }
  }
  if (idle.kind === 'deadlock') throw new Error(deadlockMessage(idle.units))
  return completeV3Execution({ state, opts, frozenManifest, runtime, stagedTask, stagedRun })
}
export function runV3Execution(state, opts, frozenManifest) {
  return runAfterLifecycleEffects({ ...opts, observedAt: opts.now }, (claim, aggregate) => (
    runV3ExecutionClaimed(state, { ...opts, dispatchAdvanceClaim: claim,
      aggregateDispatchOutcome: aggregate }, frozenManifest)
  ))
}
