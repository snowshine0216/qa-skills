// skills/qa-browser-test/scripts/lib/scenario-execution/consumeScenarioResults.mjs
// Extracted from pipeline/executionStage.mjs's runExecution (the 2026-07-28
// runExecution decomposition follow-up). Owns the consume loop: folding every
// completed scenario result written by a prior subagent round into task.json,
// emitting its scenario_end event, and running the v2 typed-dependency
// scheduler side effects.
//
// The progress reconciler runs BEFORE this loop and has already projected every
// on-disk result into structured v1/v2 progress; what remains here is the
// task.json fold, the event trail, and the legacy progress-artifact writes
// (progress-tracking/legacyProgressProjection.mjs).
import { updateScenarioStatus } from '../run-context/workflowState.mjs'
import { readJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { appendScenarioEndEvent } from '../unit-commit/eventsLogger.mjs'
import { scenarioContainerDir, unitResultPath, unitMetaPath } from '../unit-commit/unitContainer.mjs'
import { resolveProgressPath } from '../progress-tracking/progressRead.mjs'
import { projectLegacyProgress } from '../progress-tracking/legacyProgressProjection.mjs'
import { resolveScenarioStatus } from './scenarioStatus.mjs'
import { applyV2SchedulerSideEffects } from '../coverage-contract/v2SchedulerSideEffects.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { filterCurrentGenerationResults } from '../unit-commit/currentGenerationFence.mjs'

/**
 * Pure: the status one unit's result resolves to, plus the structured reason.
 *
 * D2: a missing / off-enum result.status must resolve to 'blocked', never
 * silently 'pass'. 'degraded' is derived from meta.json (the orchestrator's
 * write-meta subcommand, atomicUnitCommit) rather than result.status, and takes
 * precedence over it — a unit that produced a clean result through a silently
 * substituted agent is not a pass.
 */
export function resolveUnitOutcome(result, meta, env) {
  const fallbackUsed = !!meta?.fallback_used
  const degraded = fallbackUsed && env.ALLOW_FALLBACK !== '1'
  const { status: normalizedStatus, reason: statusReason } = resolveScenarioStatus(result.status)
  return {
    fallbackUsed,
    degraded,
    resolvedStatus: degraded ? 'degraded' : normalizedStatus,
    // A degraded unit's reason is the fallback, not whatever the result claimed.
    statusReason: statusReason && !degraded ? statusReason : null,
  }
}

// I/O: announce a unit that ran through a silently substituted agent runtime.
function warnDegradedUnit(scenarioId, meta) {
  console.error(
    `SCENARIO_DEGRADED\n  scenario_id: ${scenarioId}\n  reason: named_agent_fallback` +
    `\n  expected_agent: ${meta?.agent_name ?? 'qa-scenario-executor'}` +
    `\n  actual_runtime: ${meta?.agent_runtime ?? 'general-purpose'}` +
    `\nRecovery: Check .claude/agents/qa-scenario-executor.agent.md model field.` +
    `\nSet ALLOW_FALLBACK=1 to run with the fallback anyway.`
  )
}

async function readAdmittedResult(runDir, scenarioId, events) {
  const containerDir = scenarioContainerDir(runDir, scenarioId)
  const result = await readJson(unitResultPath(containerDir), null)
  if (!result) return { containerDir, result: null }
  const admitted = await filterCurrentGenerationResults({
    kind: 'scenario', results: [{ id: scenarioId, result }], events,
  })
  return { containerDir, result: admitted[0]?.result ?? null }
}

/**
 * I/O: fold ONE unit's on-disk result into `task` and emit its trail. Returns
 * `task` untouched when the unit has produced no result.json yet.
 *
 * Fix A1 (Task 2): a v2 run passes the frozen manifest to updateScenarioStatus so
 * an id outside its browser-unit set is rejected loudly (UNIT_NOT_IN_MANIFEST)
 * rather than silently no-op'ing — a defensive backstop, since `scenario` is
 * always drawn from the caller's already-materialized scenarios. v1
 * (coverageManifest === null) passes no manifest and is byte-identical.
 */
async function consumeOneUnitResult({
  runDir, task, scenario, coverageManifest, hasStructuredScenarios, progressPath, events,
}) {
  const { containerDir, result } = await readAdmittedResult(runDir, scenario.id, events)
  if (!result) return task

  // Post-dispatch verification: meta.json records silent-fallback usage. Absent on a
  // pre-commit run — skip gracefully rather than report a false positive.
  const meta = await readJson(unitMetaPath(containerDir), null)
  const { resolvedStatus, statusReason, fallbackUsed, degraded } = resolveUnitOutcome(result, meta, process.env)
  if (degraded) warnDegradedUnit(scenario.id, meta)

  const reasonPatch = statusReason ? { status_reason: statusReason } : {}
  const nextTask = updateScenarioStatus(task, scenario.id, resolvedStatus, {
    steps_pass: result.steps_pass || 0,
    lessons_captured: (result.lessons || []).length,
    knowledge_required: result.knowledge_required || '',
    lessons: result.lessons || [],
    screenshots: result.screenshots || [],
    observations: result.observations || [],
    ...reasonPatch,
  }, coverageManifest ? { manifest: coverageManifest } : {})

  await appendScenarioEndEvent(runDir, {
    stage: 'execution', attempt: 1, scenario_id: scenario.id,
    status: resolvedStatus, ...reasonPatch, timestamp: nowIso(),
  })
  await debugAppend(runDir, formatDebugEntry(nowIso(), 'execution:result', {
    scenarioId: scenario.id,
    status: resolvedStatus,
    lessonCount: (result.lessons || []).length,
    fallback_used: fallbackUsed,
  }))

  await projectLegacyProgress({
    runDir, scenarios: nextTask.scenarios, progressPath, scenario, result,
    resolvedStatus, hasStructuredScenarios, coverageManifest,
  })

  // Task 7 (coverage-contract v2): typed-dependency side effects for this unit's
  // just-processed result — no-op entirely for v1 runs (coverageManifest is null).
  if (coverageManifest) {
    await applyV2SchedulerSideEffects({
      runDir, manifest: coverageManifest, containerDir,
      unitId: scenario.id, resolvedStatus, result,
    })
  }
  return nextTask
}

/**
 * I/O: consume every completed scenario result in `task.scenarios`, in order,
 * threading the updated task through. Returns the folded task.
 *
 * Perf: resolveProgressPath (and the readProgress it wraps) resolves the run's
 * progress-artifact FORMAT/legacyPath — invariant for the whole run, never a
 * function of which scenario is being consumed. Resolved ONCE here (it was
 * previously called once per scenario): on a legacy run that was a full monolith
 * read+parse per scenario; on a sharded run it re-ran the entire
 * validateCanonicalProgress (every shard read + every unit re-render + edit-policy
 * diff) per scenario — O(n²) in unit count. Legacy v1 monolith reads inside
 * projectLegacyProgress remain per-unit because they depend on that unit's own
 * just-written content.
 */
export async function consumeScenarioResults({ runDir, task, coverageManifest, hasStructuredScenarios }) {
  const progressPath = await resolveProgressPath(runDir)
  const events = await readEvents(runDir)
  let consumed = task
  for (const scenario of task.scenarios) {
    consumed = await consumeOneUnitResult({
      runDir, task: consumed, scenario, coverageManifest, hasStructuredScenarios, progressPath, events,
    })
  }
  return consumed
}
