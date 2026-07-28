// I/O: state management for qa-browser-test task.json and run.json.
//
// Uses stage/scenario schema (not phase/draft-round like qa-plan-orchestrator).
// Shared utilities imported from lib/json-io.mjs.
//
// Schema notes:
//   task.json.scenarios[]  — each entry: { id, title, priority, status, steps_pass }
//     status values: 'pending' | 'pass' | 'fail' | 'blocked' | 'degraded' | 'skipped'
//       'blocked' covers two distinct causes, both legal: (1) a dispatched unit's own
//       result.json resolved to blocked (scenario-execution/scenarioStatus.mjs) — a
//       terminal outcome, status_reason (if any) is a bare string; (2) a still-pending
//       unit the execution stage itself marked blocked at stage-completion time because
//       selectEligibleUnits found no eligible candidate (fix A2, part 3) — NOT terminal
//       for scheduling, status_reason is always the structured `{ code, detail }` object
//       coverage-contract/eligibility.mjs's evaluateUnitEligibility produced (one of
//       DEPENDENCY_UNMET / SETUP_BLOCKED / RETRY_EXHAUSTED), and a later resume
//       re-evaluates it fresh once the blocking condition may have cleared.
//     meta subfield: NOT persisted inline in task.json to keep it lean.
//       Per-scenario telemetry (wiki_articles, lessons_in, lessons_out, agent_name,
//       fallback_used, etc.) lives in scenarios/<id>/meta.json (per-unit container).
//       showStatus.mjs loads those files at display time to enrich the status table.
//       See: skills/qa-browser-test/scripts/lib/run-context/showStatus.mjs

import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendStartEvent, appendEndEvent } from '../unit-commit/eventsLogger.mjs'
import { deriveSessionName } from '../browser-session/sessionName.mjs'
import { assertUnitInManifest } from '../coverage-contract/manifestReconcile.mjs'

export const STAGE_ORDER = [
  'init',
  'dependency_classification',
  'profile_collection',
  'test_plan',
  'review',
  'user_plan_approval',
  'object_creation',
  'execution',
  'knowledge_save',
  'final_report',
]

// Pure: create a default stage object
function defaultStage(status = 'pending') {
  return { status, started_at: null, completed_at: null }
}

// Pure: create a default task.
//
// v2 signature (multi-env refactor, 2026-04):
//   defaultTask(runId, qaPlanPath, envs, flags)
// where `envs` is the canonical `{ library: { urls, users }, webstation: {...}, bi_web: {...} }`
// shape produced by envParser.buildEnvs. Passwords are never written — user slots carry
// only `{ user, pass_env }`.
//
// A temporary back-compat path accepts the legacy positional signature
//   defaultTask(runId, qaPlanPath, envUrl, user, flags)
// when the third argument is a string (= legacy envUrl). This synthesises a minimal
// `envs` so existing tests that pass url+user positionally keep working while we
// migrate call sites. The back-compat path is a migration aid only; new code must
// pass `envs` directly.
export function defaultTask(runId, qaPlanPath, envsOrEnvUrl, userOrFlags, maybeFlags) {
  const timestamp = nowIso()
  let envs = null
  let flags = {}
  if (typeof envsOrEnvUrl === 'string') {
    // Legacy (envUrl, user, flags) form — kept only for test ergonomics during the
    // migration window. Production callers always invoke the envs-object form via
    // loadState + envParserCli. Deprecate once every test file migrates.
    if (process.env.QA_BROWSER_DEFAULTTASK_WARN_LEGACY === '1') {
      console.warn('[workflowState] defaultTask() called with legacy (envUrl, user) positional form. Migrate to defaultTask(runId, qaPlanPath, envs, flags).')
    }
    const envUrl = envsOrEnvUrl
    const user = typeof userOrFlags === 'string' ? userOrFlags : ''
    flags = maybeFlags || {}
    envs = envUrl || user
      ? {
          library: {
            urls: envUrl ? { default: envUrl } : {},
            users: user ? { default: { user, pass_env: 'QA_LIBRARY_DEFAULT_PASS' } } : {},
          },
        }
      : null
  } else {
    envs = envsOrEnvUrl || null
    flags = userOrFlags || {}
  }
  return {
    run_id: runId,
    qa_plan_path: qaPlanPath,
    envs,
    status: 'pending',
    flags: {
      headless: flags.headless ?? true,
      skip_confirm: flags.skip_confirm ?? false,
    },
    inputs: {
      ...(flags.objects_to_create_seed ? { objects_to_create_seed: flags.objects_to_create_seed } : {}),
    },
    stages: {
      init: defaultStage(),
      dependency_classification: defaultStage(),
      profile_collection: defaultStage(),
      test_plan: defaultStage(),
      review: defaultStage(),
      user_plan_approval: defaultStage(),
      object_creation: defaultStage('pending'),
      execution: defaultStage(),
      knowledge_save: defaultStage(),
      final_report: defaultStage(),
    },
    review_iteration: 0,
    user_plan_approval_iteration: 0,
    scenarios: [],
    created_at: timestamp,
    updated_at: timestamp,
  }
}

// Create a default run.
//
// `run_key` is the run's own identity, distinct from `run_id` — which is the
// FEATURE key (a Jira issue), shared by every run of that feature. lib/run-trace
// derives a run id from (started_at, run_key); with no key, all 20 existing
// qa-browser-test directories fall back to a directory-name id at migration.
//
// `finalized_at` starts null rather than absent. runRegistry.listRuns and
// classifyRunStatus both key on it, so an always-present field is the
// difference between "this run is still going" and "this skill never says".
export function defaultRun(runId) {
  return {
    run_id: runId,
    run_key: randomUUID(),
    strategy_test_run_dir: null,
    started_at: nowIso(),
    finalized_at: null,
  }
}

// Pure: return new task with stage status updated (immutable)
export function updateStageStatus(task, stage, status) {
  const timestamp = nowIso()
  const currentStage = task.stages[stage] || defaultStage()
  const updatedStage = {
    ...currentStage,
    status,
    ...(status === 'in_progress' ? { started_at: timestamp } : {}),
    ...(status === 'completed' ? { completed_at: timestamp } : {}),
  }
  return {
    ...task,
    status:
      stage === 'final_report' && (status === 'completed' || status === 'skipped')
        ? 'completed'
        : task.status === 'completed'
          ? 'completed'
          : 'in_progress',
    stages: { ...task.stages, [stage]: updatedStage },
    updated_at: timestamp,
  }
}

// Pure: return new task with scenario status updated (immutable).
//
// `manifest` (fix A1, Task 2) is optional and v1 callers omit it entirely — that path is
// byte-identical to before this fix, including the pre-existing silent no-op when
// `scenarioId` matches nothing in `task.scenarios` (a `.map` miss just returns the array
// unchanged). A v2 caller (a frozen coverage manifest exists) passes `{ manifest }` so an
// id outside the manifest's browser-unit set is rejected loudly instead — a typed
// `UNIT_NOT_IN_MANIFEST` error, thrown before any mutation is attempted.
export function updateScenarioStatus(task, scenarioId, status, details = {}, { manifest = null } = {}) {
  if (manifest) assertUnitInManifest({ manifest, unitId: scenarioId })
  const timestamp = nowIso()
  const scenarios = task.scenarios.map((s) =>
    s.id === scenarioId ? { ...s, status, ...details } : s,
  )
  return { ...task, scenarios, updated_at: timestamp }
}

// Pure: check if the run is completed
// final_report is the final stage; it may be 'completed' or 'skipped' (non-fatal)
export function isRunCompleted(task) {
  const finStatus = task.stages?.final_report?.status
  return finStatus === 'completed' || finStatus === 'skipped'
}

// Pure: mark a stage as in_progress — returns updated task
// Sets started_at. run is returned unchanged.
export function beginStage(task, run, stageKey) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const isResume = currentStage.status === 'in_progress' && currentStage.started_at
  const updatedStage = {
    ...currentStage,
    status: 'in_progress',
    started_at: isResume ? currentStage.started_at : timestamp,
  }
  const updatedTask = {
    ...task,
    status: task.status === 'completed' ? 'completed' : 'in_progress',
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
  return { task: updatedTask, run }
}

// Pure: mark a stage as completed or skipped — returns updated task + run.
// status: 'completed' | 'skipped'
// extra: optional object merged into the stage entry (e.g., { skipped_reason: '...' })
// run is returned unchanged.
export function finishStage(task, run, stageKey, { status = 'completed', skipped_reason } = {}) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const { completed_at: _dropCompleted, skipped_at: _dropSkipped, skipped_reason: _dropSkippedReason, ...stageRest } = currentStage
  const updatedStage = {
    ...stageRest,
    status,
    ...(status === 'completed' ? { completed_at: timestamp } : {}),
    ...(status === 'skipped' ? { skipped_at: timestamp, ...(skipped_reason ? { skipped_reason } : {}) } : {}),
  }
  // final_report is the final stage; completed OR skipped both close the run
  const taskStatus = stageKey === 'final_report' ? 'completed' : task.status === 'completed' ? 'completed' : 'in_progress'
  const updatedTask = {
    ...task,
    status: taskStatus,
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
  // Closing the run is what stamps finalized_at, and it is stamped ONCE: a
  // resume that re-runs final_report must not move the instant the run ended,
  // or a feature's run history silently reorders itself. Both terminal statuses
  // count, because both set taskStatus to 'completed' above.
  const updatedRun = taskStatus === 'completed' && !run?.finalized_at
    ? { ...run, finalized_at: timestamp }
    : run
  return { task: updatedTask, run: updatedRun }
}

// Pure: reset a stage to fresh pending state, clearing any stale timestamps.
export function resetStage(task, stageKey) {
  return {
    ...task,
    stages: {
      ...task.stages,
      [stageKey]: defaultStage('pending'),
    },
  }
}

// Pure: return the pending work list for a stage (for resume).
export function listPendingItems(task, stageKey) {
  return task.stages[stageKey]?.items_pending || []
}

// I/O: load state from runDir, creating defaults if needed
export async function loadState(runDir, options = {}) {
  await mkdir(runDir, { recursive: true })
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')

  const existingTask = await readJson(taskPath, null)
  const existingRun = await readJson(runPath, null)

  const { runId, qaPlanPath, envs, flags } = options

  const baseline = defaultTask(runId, qaPlanPath, envs, flags)
  const task = existingTask
    ? {
        ...baseline,
        ...existingTask,
        // Deep-merge stages so new default stages appear in old task.json files (backwards compat)
        stages: { ...baseline.stages, ...existingTask.stages },
        // Keep envs current — the caller's parsed `envs` always wins on resume.
        envs: envs || existingTask.envs || baseline.envs,
      }
    : baseline

  const pwSessionName = deriveSessionName(runDir)
  const run = existingRun
    ? { ...defaultRun(runId), ...existingRun, pw_session_name: existingRun.pw_session_name || pwSessionName }
    : { ...defaultRun(runId), pw_session_name: pwSessionName }

  return { taskPath, runPath, task, run }
}

// I/O: save state to disk
export async function saveState({ taskPath, runPath, task, run }) {
  const updatedTask = { ...task, updated_at: nowIso() }
  await writeJson(taskPath, updatedTask)
  await writeJson(runPath, run)
}

// I/O: wrap beginStage with an idempotent start-event append to events.jsonl.
export async function beginStageWithEvent(task, run, stageKey, { runDir, attempt = 1 } = {}) {
  const result = beginStage(task, run, stageKey)
  if (runDir) {
    await appendStartEvent(runDir, {
      stage: stageKey,
      attempt,
      timestamp: result.task.stages[stageKey].started_at,
    })
  }
  return result
}

// I/O: wrap finishStage with an idempotent end-event append to events.jsonl.
// Timestamp chain: completed_at → skipped_at → updated_at → nowIso().
// `started_at` is NOT a fallback — using it would collapse the duration to 0.
export async function finishStageWithEvent(task, run, stageKey, opts = {}) {
  const { runDir, attempt = 1, ...rest } = opts
  const result = finishStage(task, run, stageKey, rest)
  if (runDir) {
    const stage = result.task.stages[stageKey]
    const ts = stage.completed_at || stage.skipped_at || result.task.updated_at || nowIso()
    await appendEndEvent(runDir, { stage: stageKey, attempt, timestamp: ts })
  }
  return result
}
