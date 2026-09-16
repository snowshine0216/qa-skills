// skills/qa-browser-test/scripts/lib/run-reporting/finalReportDispatch.mjs
// Split out of run-reporting/finalReportStage.mjs's runFinalReport: the final_report
// stage's spawn accounting and its dispatch tail. Counting attempts as `kind === 'spawn'`
// scoped to the stage name is the same per-stage bookkeeping every spawning stage does
// (test-plan/testPlanSpawnBudget.mjs, object-provisioning/depClassifierSpawnBudget.mjs,
// review/reviewSpawnBudget.mjs).
import { join } from 'node:path'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'

// Pure: how many spawn attempts this run has already charged to the final_report stage.
// Unlike the review stage, final_report has exactly one emitter, so this is a plain count
// of its own dispatches. `since` (ISO) keeps a continued run from charging segment-1
// spawns against the reopened budget; omit it and the count is today's whole-run filter.
export function countFinalReportSpawns(events, { since } = {}) {
  return events.filter((e) => {
    if (e.kind !== 'spawn' || e.stage !== 'final_report') return false
    if (since == null) return true
    return String(e.timestamp ?? '') >= since
  }).length
}

// Pure: the retry guard. Only an ALREADY in-progress stage can be out of budget — a pending
// stage has not dispatched yet this round, so a spawn history left by an earlier, completed
// pass never blocks it. Throws a plain Error, never a SpawnSignal: this is a run-ending
// failure, not a handoff.
export function assertSpawnBudgetAvailable(stage, spawnCount) {
  if (stage?.status !== 'in_progress' || spawnCount < MAX_SPAWN_ATTEMPTS) return
  throw new Error(`final_report stage failed after ${spawnCount} spawn attempts. Missing: final_report.md`)
}

// I/O: write the manifest, open the stage, record the attempt, persist, hand off. ALWAYS
// throws — the SpawnSignal is this function's only exit, and it is what tells the
// orchestrator to dispatch the manifest and re-enter the stage.
//
// The manifest is written BEFORE the stage opens, so a crash between the two leaves a run
// whose stage is still resumable rather than one marked in_progress with nothing on disk to
// dispatch. `state` is never mutated: beginStageWithEvent returns a new task/run pair.
export async function dispatchFinalReportSpawn(state, opts, prompt, attempt) {
  const { buildFinalReportManifest } = await import('./finalReportBuilder.mjs')
  const manifestPath = join(opts.runDir, 'spawn_manifest_final_report.json')
  await writeJson(manifestPath, buildFinalReportManifest(opts.runDir, prompt))

  const { task, run } = await beginStageWithEvent(state.task, state.run, 'final_report', {
    runDir: opts.runDir,
    attempt: stageAttemptFor(state.task, 'final_report'),
  })
  await appendSpawnEvent(opts.runDir, {
    stage: 'final_report', subagent: 'qa-run-summarizer',
    attempt,
    manifest_path: manifestPath, timestamp: nowIso(),
  })
  await saveState({ ...state, task, run })
  throw spawnSignal(manifestPath)
}
