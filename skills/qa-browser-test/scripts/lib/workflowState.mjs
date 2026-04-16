// I/O: state management for qa-browser-test task.json and run.json.
//
// Uses stage/scenario schema (not phase/draft-round like qa-plan-orchestrator).
// Shared utilities imported from lib/json-io.mjs.

import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { readJson, writeJson, nowIso } from '../../../../lib/json-io.mjs'

export const STAGE_ORDER = [
  'init',
  'prerequisite_analysis',
  'dependency_classification',
  'test_plan',
  'review',
  'object_creation',
  'execution',
  'learning',
]

// Pure: create a default stage object
function defaultStage(status = 'pending') {
  return { status, started_at: null, completed_at: null }
}

// Pure: create a default task
export function defaultTask(runId, qaPlanPath, envUrl, user, flags = {}) {
  const timestamp = nowIso()
  return {
    run_id: runId,
    qa_plan_path: qaPlanPath,
    env_url: envUrl,
    user,
    status: 'pending',
    flags: {
      create_objects: flags.createObjects ?? false,
      headless: flags.headless ?? true,
    },
    stages: {
      init: defaultStage(),
      prerequisite_analysis: defaultStage(),
      dependency_classification: defaultStage(),
      test_plan: defaultStage(),
      review: defaultStage(),
      object_creation: defaultStage('pending'),
      execution: defaultStage(),
      learning: defaultStage(),
    },
    review_iteration: 0,
    prerequisites: [],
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
    started_at: timestamp,
    updated_at: timestamp,
    init_completed_at: null,
    prerequisite_analysis_completed_at: null,
    dependency_classification_completed_at: null,
    test_plan_completed_at: null,
    review_completed_at: null,
    object_creation_completed_at: null,
    execution_completed_at: null,
    learning_completed_at: null,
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
    status: status === 'completed' && stage === 'learning' ? 'completed' : task.status === 'completed' ? 'completed' : 'in_progress',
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
export function isRunCompleted(task) {
  return task.stages?.learning?.status === 'completed'
}

// I/O: load state from runDir, creating defaults if needed
export async function loadState(runDir, options = {}) {
  await mkdir(runDir, { recursive: true })
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')

  const existingTask = await readJson(taskPath, null)
  const existingRun = await readJson(runPath, null)

  const { runId, qaPlanPath, envUrl, user, flags } = options

  const task = existingTask
    ? { ...defaultTask(runId, qaPlanPath, envUrl, user, flags), ...existingTask }
    : defaultTask(runId, qaPlanPath, envUrl, user, flags)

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
