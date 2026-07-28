// skills/qa-browser-test/scripts/lib/coverage-contract/v3ExecutionDispatch.mjs
// Slice 7a (Task 12a) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated six
// symbols here verbatim from runStage.mjs. Slice 7b (Task 12b) then split
// this module at its v2/v3 seam: isUnitEligibleInRun,
// emitExpansionForTerminalFailures, and applyV2SchedulerSideEffects moved
// out to coverage-contract/v2SchedulerSideEffects.mjs — zero call edges
// crossed that split, so the two halves never called each other. What
// remains here is the v3 execution-dispatch trio runExecution depends on:
// v3DispatchEntries, emitV3ExecutionManifest, and runV3Execution.
// runExecution itself (565 AST lines) moved to pipeline/executionStage.mjs
// in the same slice.

import { join } from 'node:path'
import { readJson, writeJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import {
  loadV3Runtime,
  ingestV3Results,
  collectV3FeedbackAttempts,
  syncV3TaskScenarios,
  runnableV3Scenarios,
  stateCompatibleV3Scenarios,
  v3Completion,
  appliedGateWaivers,
} from './v3ExecutionRuntime.mjs'
import { readGateWaiver } from './gateWaiver.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { buildFeedbackResults, writeFeedbackResults } from './feedbackRecorder.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildScenarioPrompt, buildScenarioManifest, buildScenarioBatchManifest } from '../scenario-execution/scenarioRunner.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { assertRequiredEnv } from '../browser-session/manifestPreflight.mjs'
import { saveState, beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'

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

export async function runV3Execution(state, opts, frozenManifest) {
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
