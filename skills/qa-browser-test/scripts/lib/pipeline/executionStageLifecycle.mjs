// skills/qa-browser-test/scripts/lib/pipeline/executionStageLifecycle.mjs
// Extracted from pipeline/executionStage.mjs's runExecution (the 2026-07-28
// runExecution decomposition follow-up). Owns the run-level bookkeeping Stage 6
// performs around a batch — the resume event and the findings-prompt detour —
// plus BOTH of the ways the stage can end: completing because nothing is
// runnable, or dispatching the batch it selected.
import { join } from 'node:path'
import { saveState, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendProgressEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { scenarioContainerDir, unitResultPath } from '../unit-commit/unitContainer.mjs'
import { findJustCompletedZeroFindingsScenario } from '../unit-commit/findingsSummary.mjs'
import { persistBlockedReasons } from '../coverage-contract/blockedReasons.mjs'
import { clearStaleSchedulingBlocks } from '../scenario-execution/executionBatchSelection.mjs'
import {
  assertStrategyTestRunDir, loadInvariantsDoc, prepareDispatchManifest,
} from '../scenario-execution/executionDispatchManifest.mjs'
import { initLegacyProgressFileIfMissing } from '../progress-tracking/legacyProgressInit.mjs'
import { spawnSignal } from './spawnSignal.mjs'
import { persistNoSelectionWait } from '../coverage-contract/schedulerWaitPersist.mjs'
import { lastProgressOrSpawnAt } from '../coverage-contract/schedulerWaitReason.mjs'

/**
 * I/O: record this resume, once at least one unit has reached a terminal state.
 *
 * Resumes are counted by scenario_start events (one per REAL dispatch). Since #374
 * these are written only by the orchestrator's mark-scenario-dispatched — the same call
 * that writes the spawn event — so this counts actual subagent dispatches, not manifest
 * emissions. A run that only ever rebuilt manifests correctly reports 0.
 */
export async function appendExecutionResumeEvent({ runDir, task }) {
  const completedSoFar = task.scenarios.filter(
    (s) => s.status !== 'pending' && s.status !== 'error',
  ).length
  if (completedSoFar === 0) return

  const events = await readEvents(runDir)
  const resumeCount = events.filter((e) => e.kind === 'scenario_start' && e.stage === 'execution').length
  await appendProgressEvent(runDir, {
    stage: 'execution', attempt: 1, resume_count: resumeCount, timestamp: nowIso(),
  })
}

/**
 * I/O (3C): when prompt-on-missing-findings is enabled, detour to a findings-prompt
 * subagent for the first just-completed scenario that captured nothing. Throws a
 * spawn signal when it dispatches; returns normally when there is nothing to prompt
 * about, which is every run with the flag off.
 */
export async function maybeSpawnFindingsPrompt({ runDir, state, task, run, env }) {
  if (env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS !== '1') return

  const zeroFindingScenario = await findJustCompletedZeroFindingsScenario(task, runDir)
  if (!zeroFindingScenario) return

  const manifestPath = join(runDir, `spawn_manifest_findings_prompt_${zeroFindingScenario.id}.json`)
  await writeJson(manifestPath, {
    type: 'findings_prompt',
    scope: 'scenario',
    scenario_id: zeroFindingScenario.id,
    findings_count: 0,
    result_path: unitResultPath(scenarioContainerDir(runDir, zeroFindingScenario.id)),
  })
  await saveState({ ...state, task, run })
  throw spawnSignal(manifestPath)
}

/**
 * I/O: complete the execution stage when selection returned nothing runnable.
 *
 * Fix A2 (Task 5): persist WHY every remaining pending unit didn't run — into
 * task.scenarios and (v2) the sharded progress store — BEFORE completing the stage, so a
 * later resume or the final report can read machine-readable reasons instead of
 * re-deriving "no result.json produced" from nothing.
 *
 * The Plan-D end-of-run scratch GC that used to hang off this function is retired with the
 * persistence probe whose leftovers it collected — see ../browser-session/lanePreflight.mjs.
 * It was gated on `preflight.persistenceProbeEnabled`, which nothing ever wrote, so it wrote
 * scratch_gc.json in zero runs; nothing now creates a scratch object to collect either.
 */
export async function completeExecutionWithNoSelection({
  state, runDir, task, stagedRun, blocked, coverageManifest,
}) {
  const events = await readEvents(runDir)
  await persistNoSelectionWait(runDir, blocked, { last_progress_or_spawn_at: lastProgressOrSpawnAt(events) })
  const held = [...blocked.values()].filter((reason) => reason?.code === 'PREREQUISITE_HELD')
  if (held.length > 0) {
    const pausedRun = { ...stagedRun, control_state: 'paused_blocker' }
    await saveState({ ...state, task, run: pausedRun })
    return { ...state, task, run: pausedRun }
  }
  const taskWithBlockedReasons = await persistBlockedReasons({ task, runDir, blocked, coverageManifest })

  const { task: completedTask, run: completedRun } =
    await finishStageWithEvent(taskWithBlockedReasons, stagedRun, 'execution', {
      runDir, attempt: stageAttemptFor(taskWithBlockedReasons, 'execution'),
    })
  return { ...state, task: completedTask, run: completedRun }
}

/**
 * I/O: dispatch the selected batch — the stage's other terminal outcome. Always
 * throws a spawn signal; never returns normally.
 *
 * Step order is load-bearing and matches the pre-decomposition sequence: both
 * fail-fast guards (Stage 1's strategy-test binding, then the invariants document)
 * run BEFORE anything is written, so a run that cannot dispatch does not first
 * create a legacy progress file. Only then is the v1 progress document created if
 * missing — independent of which scenarios dispatch this round — and only then is
 * the spawn manifest built and persisted.
 */
export async function dispatchSelectedBatch({
  state, runDir, task, run, stagedTask, stagedRun, batch, envInfo, scenarios, coverageManifest, env,
  sessionOwnerDir, authenticationBoundary,
}) {
  const dispatchTask = clearStaleSchedulingBlocks(stagedTask, batch.selected, coverageManifest)

  assertStrategyTestRunDir(run)
  const invariantsDoc = await loadInvariantsDoc(runDir)

  const manifestPath = await prepareDispatchManifest({
    runDir, run, envInfo, invariantsDoc,
    selected: batch.selected, generationFor: batch.generationFor,
    laneCount: batch.laneCount, testable: batch.testable, env, coverageManifest,
    sessionOwnerDir, authenticationBoundary,
    prepareProgress: () => initLegacyProgressFileIfMissing({ runDir, issueKey: task.run_id, envInfo, scenarios }),
  })

  // Emitting a manifest is not a dispatch and books no attempt — see #374 in
  // prepareDispatchManifest.
  await saveState({ ...state, task: dispatchTask, run: stagedRun })
  throw spawnSignal(manifestPath)
}
