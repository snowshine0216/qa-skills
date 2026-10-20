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
import { prepareRunStateDirectory } from './stateDirectory.mjs'
import { readJson, writeJsonAtomic, nowIso } from '../../../../../lib/json-io.mjs'
import { mergeTraceWriteFailures, STICKY_FLAG_KEY } from '../../../../../lib/run-trace/stickyFlag.mjs'
import { defaultRun, stampFinalization, stampRunFinalizeProvenance } from './runIdentity.mjs'
import { appendStartEvent, appendEndEvent } from '../unit-commit/eventsLogger.mjs'
import { deriveSessionName } from '../browser-session/sessionName.mjs'
import { assertUnitInManifest } from '../coverage-contract/manifestReconcile.mjs'

export const STAGE_ORDER = [
  'init',
  'dependency_classification',
  'profile_collection', 'test_objects_manifest',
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
      headless: flags.headless ?? true, skip_confirm: flags.skip_confirm ?? false,
      ...(flags.scenario_filter ? { scenario_filter: flags.scenario_filter } : {}),
    },
    inputs: {
      ...(flags.objects_to_create_seed ? { objects_to_create_seed: flags.objects_to_create_seed } : {}),
    },
    stages: {
      init: defaultStage(),
      dependency_classification: defaultStage(),
      profile_collection: defaultStage(), test_objects_manifest: defaultStage(),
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

// Completion belongs to the current publication; completed/skipped legacy reports remain final.
export function isRunCompleted(task) {
  const finStatus = task.stages?.final_report?.status
  const currentReport = !task.checkpoint_publication_id || task.final_report_checkpoint_publication_id === task.checkpoint_publication_id
  return currentReport && (finStatus === 'completed' || finStatus === 'skipped')
}

// Pure: mark a stage in_progress, setting started_at; run is unchanged.
export function beginStage(task, run, stageKey, stageDetails = {}) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const isResume = currentStage.status === 'in_progress' && currentStage.started_at
  const updatedStage = {
    ...currentStage,
    ...stageDetails,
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
export function finishStage(task, run, stageKey, { status = 'completed', skipped_reason, stageDetails = {} } = {}) {
  const timestamp = nowIso()
  const currentStage = task.stages[stageKey] || defaultStage()
  const { completed_at: _dropCompleted, skipped_at: _dropSkipped, skipped_reason: _dropSkippedReason, ...stageRest } = currentStage
  const updatedStage = {
    ...stageRest,
    ...stageDetails,
    status,
    ...(status === 'completed' ? { completed_at: timestamp } : {}),
    ...(status === 'skipped' ? { skipped_at: timestamp, ...(skipped_reason ? { skipped_reason } : {}) } : {}),
  }
  // final_report is the final stage; completed OR skipped both close the run
  const taskStatus = stageKey === 'final_report' ? 'completed' : task.status === 'completed' ? 'completed' : 'in_progress'
  const updatedTask = {
    ...task,
    status: taskStatus,
    ...(stageKey === 'final_report' && task.checkpoint_publication_id ? { final_report_checkpoint_publication_id: task.checkpoint_publication_id } : {}),
    stages: { ...task.stages, [stageKey]: updatedStage },
    updated_at: timestamp,
  }
  return { task: updatedTask, run: stampFinalization(run, taskStatus, timestamp) }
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

export function listPendingItems(task, stageKey) {
  return task.stages[stageKey]?.items_pending || []
}

// I/O: load state from runDir, creating defaults if needed
export async function loadState(runDir, options = {}) {
  await prepareRunStateDirectory(runDir)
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
  // A corrupt existing run.json is evidence, not an empty state. Fail closed
  // instead of overwriting it while attempting to preserve recorder-only data.
  const onDisk = await readJson(runPath, null)
  const durableRun = mergeTraceWriteFailures(run, onDisk?.[STICKY_FLAG_KEY])
  await writeJsonAtomic(taskPath, updatedTask)
  await writeJsonAtomic(runPath, durableRun)
}

// I/O: wrap beginStage with an idempotent start-event append to events.jsonl.
export async function beginStageWithEvent(task, run, stageKey, { runDir, attempt = 1, stageDetails = {} } = {}) {
  const result = beginStage(task, run, stageKey, stageDetails)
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
  const finished = finishStage(task, run, stageKey, rest)
  const result = stageKey === 'final_report'
    ? { ...finished, run: stampRunFinalizeProvenance(finished.run) }
    : finished
  if (runDir) {
    const stage = result.task.stages[stageKey]
    const ts = stage.completed_at || stage.skipped_at || result.task.updated_at || nowIso()
    await appendEndEvent(runDir, { stage: stageKey, attempt, timestamp: ts })
  }
  return result
}
