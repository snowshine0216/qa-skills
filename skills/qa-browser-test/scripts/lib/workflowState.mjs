// I/O: state management for qa-browser-test task.json and run.json.
//
// Uses stage/scenario schema (not phase/draft-round like qa-plan-orchestrator).
// Shared utilities imported from lib/json-io.mjs.
//
// Schema notes:
//   task.json.scenarios[]  — each entry: { id, title, priority, status, steps_pass }
//     status values: 'pending' | 'pass' | 'fail' | 'degraded' | 'skipped'
//     meta subfield: NOT persisted inline in task.json to keep it lean.
//       Per-scenario telemetry (wiki_articles, lessons_in, lessons_out, agent_name,
//       fallback_used, etc.) lives in scenario_meta_<id>.json alongside the run.
//       showStatus.mjs loads those files at display time to enrich the status table.
//       See: skills/qa-browser-test/scripts/lib/showStatus.mjs

import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { readJson, writeJson, nowIso } from '../../../../lib/json-io.mjs'
import { appendStartEvent, appendEndEvent } from './eventsLogger.mjs'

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

// Pure: create a default run
export function defaultRun(runId) {
  const timestamp = nowIso()
  return {
    run_id: runId,
    strategy_test_run_dir: null,
    started_at: timestamp,
    updated_at: timestamp,
    last_active_stage: null,
    init_completed_at: null,
    dependency_classification_completed_at: null,
    profile_collection_completed_at: null,
    test_plan_completed_at: null,
    review_completed_at: null,
    user_plan_approval_completed_at: null,
    object_creation_completed_at: null,
    execution_completed_at: null,
    knowledge_save_completed_at: null,
    final_report_completed_at: null,
    spawn_history: [],
    summary: null,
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

// Pure: return new task with scenario status updated (immutable)
export function updateScenarioStatus(task, scenarioId, status, details = {}) {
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
// Sets started_at, updates last_active_stage in run.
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
  const updatedRun = { ...run, last_active_stage: stageKey, updated_at: timestamp }
  return { task: updatedTask, run: updatedRun }
}

// Pure: mark a stage as completed or skipped — returns updated task + run.
// status: 'completed' | 'skipped'
// extra: optional object merged into the stage entry (e.g., { skipped_reason: '...' })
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
  const completedKey = `${stageKey}_completed_at`
  const updatedRun = {
    ...run,
    ...(status === 'completed' ? { [completedKey]: timestamp } : {}),
    updated_at: timestamp,
  }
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

// Pure: record completion of one item in a multi-item stage (e.g., object_creation).
// Bumps items_completed, removes itemKey from items_pending.
export function recordItemCompletion(task, stageKey, itemKey) {
  const timestamp = nowIso()
  const stage = task.stages[stageKey] || {}
  const pending = (stage.items_pending || []).filter((k) => k !== itemKey)
  const updatedStage = {
    ...stage,
    items_completed: (stage.items_completed || 0) + 1,
    items_pending: pending,
  }
  return {
    ...task,
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
}

// Pure: return the pending work list for a stage (for resume).
export function listPendingItems(task, stageKey) {
  return task.stages[stageKey]?.items_pending || []
}

// Pure: append one entry to run.spawn_history.
export function appendSpawnHistory(run, entry) {
  return { ...run, spawn_history: [...(run.spawn_history || []), entry] }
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

  const run = existingRun
    ? { ...defaultRun(runId), ...existingRun }
    : defaultRun(runId)

  return { taskPath, runPath, task, run }
}

// I/O: save state to disk
export async function saveState({ taskPath, runPath, task, run }) {
  const timestamp = nowIso()
  const updatedTask = { ...task, updated_at: timestamp }
  const updatedRun = { ...run, updated_at: timestamp }
  await writeJson(taskPath, updatedTask)
  await writeJson(runPath, updatedRun)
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
