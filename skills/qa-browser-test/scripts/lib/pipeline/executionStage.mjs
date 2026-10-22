// skills/qa-browser-test/scripts/lib/pipeline/executionStage.mjs
// Stage 6 orchestration; focused collaborators own state preparation, result
// consumption, batch selection, lifecycle, progress initialization, and manifests.
import { readLaneRuntimeEnvironment } from '../environment/laneRuntimeEnvironment.mjs'
import { join } from 'node:path'
import { beginStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { hasReopenableBlockedUnit } from '../coverage-contract/eligibilityInputs.mjs'
import { assertV3RolloutMode } from '../coverage-contract/v3RolloutGuard.mjs'
import { runV3Execution } from '../coverage-contract/v3ExecutionDispatch.mjs'
import { consumeScenarioResults } from '../scenario-execution/consumeScenarioResults.mjs'
import { ensureRunCapture } from '../defect-detection/captureProbe.mjs'
import { selectResumableExecutionBatch } from '../execution-findings/resumeSelection.mjs'
import {
  projectScenariosToScope, resolveExecutionScope, resolveFrozenScenarioExpression,
} from '../scenario-execution/executionScope.mjs'
import { prepareExecutionState } from './executionStatePreparation.mjs'
import {
  appendExecutionResumeEvent, maybeSpawnFindingsPrompt,
  completeExecutionWithNoSelection, dispatchSelectedBatch,
} from './executionStageLifecycle.mjs'
import { runAfterLifecycleEffects } from '../dispatch-control/lifecycleEffectBoundary.mjs'
import { currentExecutionState, runWithExecutionAuthentication } from '../dispatch-control/executionAuthenticationEffects.mjs'
import { persistTerminationWait } from '../coverage-contract/schedulerWaitPersist.mjs'
import {
  freezePrerequisitesBeforeExecution, readCommittedExecutionPolicy,
} from '../execution-control/policyRepository.mjs'
import { resolveV2PrerequisiteUnits } from '../execution-control/prerequisites.mjs'
import { advanceExecutionControl } from '../dispatch-control/executionControlAdvance.mjs'
import { spawnSignal } from './spawnSignal.mjs'
import { generateCoverageExecutionManifest } from '../coverage-contract/manifestGeneration.mjs'
import { loadInvariantsDoc } from '../scenario-execution/executionDispatchManifest.mjs'
import { captureOrchestratorDispositions } from '../execution-findings/orchestratorDispositions.mjs'
// Corrupt v3 detection falls through to the attributed v2/input guards below.
// Absence here never authorizes dispatch from an unreadable frozen manifest.
async function readFrozenV3Manifest(runDir) {
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
  return manifest?.coverage_contract_version === 3 ? manifest : null
}
/**
 * I/O: should an already-completed execution stage reopen?
 *
 * Review finding #1: re-evaluate ONLY the units this stage itself scheduling-blocked
 * (DEPENDENCY_UNMET/SETUP_BLOCKED — never RETRY_EXHAUSTED) against CURRENT deps/setup
 * state before accepting the stage as permanently done. If at least one is eligible now,
 * the caller falls through into the exact same resume path an 'in_progress' execution
 * stage already takes — beginStageWithEvent reopens the stage as part of its normal
 * bookkeeping, and the real selection re-checks every candidate for real (this probe only
 * decides whether to bother at all). Otherwise: no reopen, no loop, idempotent.
 */
async function shouldReopenCompletedExecution({ task, runDir }) {
  if (task.stages.execution.status !== 'completed') return true
  return await hasReopenableBlockedUnit({ task, runDir })
}
async function beginScopedLegacyExecution({ consumedTask, run, runDir, opts, scenarios, coverageManifest }) {
  const expression = resolveFrozenScenarioExpression(
    consumedTask.flags?.scenario_filter, opts.scenarioFilter,
  )
  const scope = await resolveExecutionScope({
    runDir, expression, candidates: scenarios,
    sourceDigest: coverageManifest?.content_hash ?? null,
  })
  const task = { ...consumedTask, scenarios: projectScenariosToScope(consumedTask.scenarios, scope) }
  const started = await beginStageWithEvent(task, { ...run, execution_scope: scope }, 'execution', {
    runDir, attempt: stageAttemptFor(task, 'execution'),
  })
  return { scope, scopedTask: task, ...started }
}

export function taskAfterAbsenceSelection(batch, stagedTask) {
  return batch.task ?? stagedTask
}

// Exported for in-process regression coverage of the execution loop, matching the other
// stage handlers. STAGE_HANDLERS (stageDispatch.mjs) is the production caller.
//
// `ensureRunCapture` probes the playwright-cli capture capability ONCE per run and persists
// run.capture, so the C3 error-channel block reaches the prompts this stage is about to build
// — the channel's missing writer (see ../defect-detection/captureProbe.mjs). It is idempotent
// on run.capture's presence, so a resumed run reuses the decision its earlier prompts were
// built against rather than re-deciding mid-run, and `capturedRun` replaces `stagedRun` on
// BOTH exits so the saveState on either path persists the probe rather than clobbering it.
async function haltIfTerminationRequired(runDir, lifecycle, now) {
  if ((lifecycle.termination_required ?? []).length === 0) return false
  await persistTerminationWait(runDir, { now })
  return true
}

const policyBindingUnits = (task, manifest) => manifest?.coverage_contract_version === 2
  ? resolveV2PrerequisiteUnits(manifest.execution_units ?? [], task.scenarios ?? [])
  : task.scenarios ?? []

async function validateExecutionPolicy(task, opts) {
  const { runDir, dispatchAdvanceClaim } = opts
  const preparation = await readJson(join(runDir, 'context', 'execution_policy_preparation.json'), null)
  if (!preparation) {
    if (!await readCommittedExecutionPolicy(runDir)) return null
    const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
    return freezePrerequisitesBeforeExecution({ runDir, runId: task.run_id,
      units: task.scenarios ?? [], manifest: manifest ?? {}, dispatchAdvanceClaim })
  }
  const manifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null).catch(() => null)
  if (manifest?.coverage_contract_version === 2 && manifest.content_hash) {
    await generateCoverageExecutionManifest(runDir)
  }
  await freezePrerequisitesBeforeExecution({ runDir, runId: task.run_id,
    units: policyBindingUnits(task, manifest), manifest: manifest ?? {}, dispatchAdvanceClaim })
  return readCommittedExecutionPolicy(runDir)
}

async function prepareExecutionControl(task, opts) {
  const { runDir, dispatchAdvanceClaim } = opts
  if (!await validateExecutionPolicy(task, opts)) return null
  const control = await advanceExecutionControl({ ...opts, dispatchAdvanceClaim })
  if (control.work_ready.length > 0) throw spawnSignal(control.work_ready[0].manifest_path)
  return control
}

async function runFrozenV3Execution(state, opts, run, lifecycle, manifest) {
  const invariantsDoc = await loadInvariantsDoc(opts.runDir)
  assertV3RolloutMode()
  return runV3Execution({ ...state, run }, {
    ...opts, aggregateDispatchOutcome: lifecycle, invariantsDoc,
  }, manifest)
}
async function runExecutionClaimed(state, opts) {
  const { task } = state
  const { runDir } = opts
  if (!(await shouldReopenCompletedExecution({ task, runDir }))) return state
  const lifecycle = opts.aggregateDispatchOutcome
  if (!lifecycle) throw new Error('DISPATCH_LIFECYCLE_AGGREGATE_REQUIRED')
  if (await haltIfTerminationRequired(runDir, lifecycle, opts.now)) return state
  const frozenV3Manifest = await readFrozenV3Manifest(runDir)
  if (frozenV3Manifest) {
    // v3 needs the same capture source before branching past classic dispatch.
    const run = await ensureRunCapture({ runPath: state.runPath, run: state.run })
    return runFrozenV3Execution(state, opts, run, lifecycle, frozenV3Manifest)
  }
  const prepared = await prepareExecutionState({ task, runDir })
  const { scenarios, coverageManifest, hasStructuredScenarios, envInfo } = prepared
  const consumedTask = await consumeScenarioResults({
    runDir, task: prepared.task, coverageManifest, hasStructuredScenarios,
  })

  await appendExecutionResumeEvent({ runDir, task: consumedTask })
  await maybeSpawnFindingsPrompt({ runDir, state, task: consumedTask, run: state.run, env: process.env })
  const { scope, scopedTask, task: stagedTask, run: stagedRun } = await beginScopedLegacyExecution({
    consumedTask, run: state.run, runDir, opts, scenarios, coverageManifest,
  })
  await captureOrchestratorDispositions({ runDir, task: scopedTask, scenarios, scope, coverageManifest, now: opts.now })
  const capturedRun = await ensureRunCapture({ runPath: state.runPath, run: stagedRun })

  const batch = await selectResumableExecutionBatch({
    runDir, task: stagedTask, scenarios, coverageManifest,
    scenarioFilter: scope.expression ? scope.selected_ids.join(',') : null, env: await readLaneRuntimeEnvironment(runDir),
  })
  await captureOrchestratorDispositions({ runDir, task: taskAfterAbsenceSelection(batch, scopedTask),
    scenarios, scope, coverageManifest, blocked: batch.blocked, now: opts.now })
  if (batch.selected.length === 0 && batch.findings_paused) return { ...state, task: stagedTask, run: capturedRun }

  if (batch.selected.length === 0) {
    return await completeExecutionWithNoSelection({
      state, runDir, task: taskAfterAbsenceSelection(batch, stagedTask), stagedRun: capturedRun,
      blocked: batch.blocked, coverageManifest,
    })
  }

  return await dispatchSelectedBatch({
    state, runDir, task: scopedTask, run: capturedRun,
    stagedTask: taskAfterAbsenceSelection(batch, stagedTask), stagedRun: capturedRun, batch,
    envInfo, scenarios, coverageManifest, env: process.env,
    sessionOwnerDir: opts.sessionOwnerDir,
    authenticationBoundary: opts.executionAuthentication,
  })
}

function runExecutionWithLifecycle(state, opts) {
  return runAfterLifecycleEffects({ ...opts, observedAt: opts.now,
    beforeCapture: async (claim) => prepareExecutionControl((await currentExecutionState(state, opts)).task,
      { ...opts, dispatchAdvanceClaim: claim }) }, async (claim, aggregate) => {
    const current = await currentExecutionState(state, opts)
    await validateExecutionPolicy(current.task, { ...opts, dispatchAdvanceClaim: claim })
    return runExecutionClaimed(current, { ...opts, dispatchAdvanceClaim: claim,
      aggregateDispatchOutcome: aggregate })
  })
}

export function runExecution(state, opts) {
  return runWithExecutionAuthentication(state, opts, runExecutionWithLifecycle)
}
