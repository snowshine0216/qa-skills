import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
// skills/qa-browser-test/scripts/lib/scenario-execution/executionScenarioRebuild.mjs
// Extracted from pipeline/executionStage.mjs's runExecution (the 2026-07-28
// runExecution decomposition follow-up). Owns rebuilding the two views Stage 6
// works from, once per entry: `scenarios` (the dispatchable units, parsed fresh
// from the progress document) and `task.scenarios` (the persisted per-unit
// bookkeeping projected onto whichever contract version the run is on).
import { fileExists } from '../../../../../lib/json-io.mjs'
import { parseTestProgress, reconcileScenariosWithTask } from '../progress-tracking/parseTestProgress.mjs'
import { scenarioContainerDir, unitResultPath } from '../unit-commit/unitContainer.mjs'
import { isSchedulingBlocked } from '../coverage-contract/unitScheduling.mjs'
import { materializeAndQuarantine } from '../unit-commit/quarantineStore.mjs'
import { partitionExecutableScenarios } from './executableScenarios.mjs'

// I/O: announce units the partition could not dispatch. Any non-skipped unit
// carrying none of steps/checks/setup_steps lands here and is reported loudly,
// so a silent "execution complete" over undispatchable work can never recur.
function announceNonExecutableUnits(units) {
  if (units.length === 0) return
  console.error(
    `DISPATCH_EMPTY_UNITS_EXCLUDED\n  ${units.length} non-skipped unit(s) carry no steps, checks, or setup_steps and cannot be dispatched: `
    + units.map((s) => s.id).join(', '),
  )
}

/**
 * I/O: rebuild ONE unit's persisted bookkeeping entry from its reconciled
 * parse plus its prior-round entry.
 *
 * Regression fix (executed re-review of 941dd735+b5c9cff5): this entry used to omit
 * `status_reason` entirely, so a scheduling-blocked unit (DEPENDENCY_UNMET/SETUP_BLOCKED
 * — see unitScheduling.mjs) with no result.json silently lost its structured reason on
 * every resume reaching this branch (any v2 run, sharded or monolith). Once dropped,
 * isSchedulingBlocked no longer recognized the unit, statusForScheduling reported the
 * literal terminal 'blocked', and a later resume could never re-select it — the reopened
 * round re-completed the stage dispatching nothing, and persistBlockedReasons never got a
 * chance to re-add the lost reason (nothing re-evaluates a unit selectEligibleUnits never
 * even sees as a candidate).
 *
 * Carried forward the same conditional way steps_pass/lessons_captured/screenshots already
 * are — only for a unit this rebuild still finds terminal whose PRIOR round's entry was
 * itself scheduling-blocked. Guarded by `hasOwnResult` (a real result.json on disk) so a
 * unit that actually dispatched and produced a result never carries a stale reason
 * forward — its status_reason re-derives from the result each round in the consume loop.
 */
async function rebuildScenarioEntry({ runDir, scenario, existing }) {
  const mappedStatus = scenario.status === 'pending' || scenario.status === 'in_progress'
    ? 'pending'
    : scenario.status
  const isTerminal = !!existing && mappedStatus !== 'pending'
  const hasOwnResult = await fileExists(unitResultPath(scenarioContainerDir(runDir, scenario.id)))
  const carriesSchedulingBlockReason = isTerminal && !hasOwnResult && isSchedulingBlocked(existing)
  return {
    id: scenario.id,
    title: scenario.title,
    priority: scenario.priority,
    status: mappedStatus,
    ...(scenario.credit_status !== undefined ? { credit_status: scenario.credit_status } : {}),
    steps_total: (scenario.steps || []).length,
    steps_pass: isTerminal ? (existing.steps_pass ?? 0) : 0,
    lessons_captured: isTerminal ? (existing.lessons_captured ?? 0) : 0,
    screenshots: isTerminal ? (existing.screenshots ?? []) : [],
    ...(carriesSchedulingBlockReason ? { status_reason: existing.status_reason } : {}),
  }
}

/**
 * I/O: project the rebuilt entries onto `task` for the run's contract version.
 *
 * v1 (coverageManifest === null) is byte-identical to the pre-Fix-A1 behavior:
 * task.scenarios is exactly `rebuiltScenarios`.
 *
 * v2 routes them through materializeAndQuarantine so a browser unit the just-parsed
 * markdown dropped (truncated/corrupted test_progress.md, or a stale resume — the
 * BCIN-8337 244-vs-190 shape) is restored instead of silently vanishing, matching the
 * freeze-time identity contract. Extras (an id the manifest does not own) are quarantined
 * rather than dropped in place. `knownStatuses` carries every RAW pre-partition parsed
 * status, consulted ONLY when seeding a unit missing from `rebuiltScenarios`, so a v2 unit
 * whose raw status was 'skipped' (and is therefore excluded from `executable`) seeds with
 * its true 'skipped' status instead of being mislabeled 'pending'.
 *
 * v3 passes through UNTOUCHED. It owns its own unit identity (projectV3Scenarios seeds
 * task.scenarios at test_plan; v3ExecutionRuntime maintains them from the unit journal),
 * has no test_progress.md to re-parse and no `kind: 'browser'` units to project, so BOTH
 * other arms would rebuild it to zero and silently erase the v3 projection — observed as
 * "non-terminal units but none are runnable" at execution.
 */
async function projectRebuiltTask({ runDir, task, parsedScenarios, rebuiltScenarios, coverageManifest }) {
  if (coverageManifest?.coverage_contract_version === 3) return task
  if (!coverageManifest) return { ...task, scenarios: rebuiltScenarios }

  const knownStatuses = new Map((parsedScenarios || []).map((s) => [s.id, s.status]))
  const materialized = await materializeAndQuarantine({
    runDir, manifest: coverageManifest, scenarios: rebuiltScenarios, knownStatuses,
  })
  return { ...task, scenarios: materialized.scenarios }
}

/**
 * Pure: the dispatchable view for a run with NO progress document — every unit
 * already tracked in task.json, marked testable. New units cannot be added.
 */
export function scenariosFromTaskState(task) {
  return (task.scenarios || []).map((s) => ({ ...s, testable: true, steps: s.steps || [] }))
}

/**
 * I/O: rebuild both views from the run's progress document. Returns the
 * dispatchable `scenarios` and the projected `task`.
 *
 * Workstream A (#1): a v2 unit carries `checks`/`setup_steps`, never `steps` (only the v1
 * branch sets `steps`, and it never sets `checks`/`setup_steps`). partitionExecutableScenarios
 * treats a unit as executable if it carries steps (v1), checks (v2) OR setup_steps (v2
 * setup-only) — the last term closes the silent-drop where a setup-only v2 unit
 * (steps=[] & checks=[]) fell out of dispatch. v1 documents are byte-identical.
 */
export async function rebuildExecutionScenarios({ runDir, task, testProgressText, coverageManifest }) {
  const progress = await readProgressOrNull(runDir)
  const parsed = progress?.parsed ?? parseTestProgress(testProgressText)
  const { executable, empty: nonExecutableUnits } = partitionExecutableScenarios(parsed.scenarios)
  announceNonExecutableUnits(nonExecutableUnits)

  const scenarios = executable.map((s) => ({ ...s, testable: true }))
  const reconciled = reconcileScenariosWithTask(scenarios, task.scenarios || [])
  const taskById = new Map((task.scenarios || []).map((s) => [s.id, s]))
  const rebuiltScenarios = await Promise.all(reconciled.map((s) =>
    rebuildScenarioEntry({ runDir, scenario: s, existing: taskById.get(s.id) })))

  return {
    scenarios,
    task: await projectRebuiltTask({
      runDir, task, parsedScenarios: parsed.scenarios, rebuiltScenarios, coverageManifest,
    }),
  }
}
