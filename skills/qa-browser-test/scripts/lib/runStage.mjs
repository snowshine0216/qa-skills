// CLI entry point: dispatches to individual stage functions.
// Usage: node scripts/lib/runStage.mjs <stage> <runDir> [--qa-plan <path>] [--env-url <url>] [--user <u>] [--create-objects] [--scenario-timeout <min>]
//
// Follows the runPhase.mjs pattern from qa-plan-orchestrator:
// - Loads state from runDir
// - Runs the requested stage
// - Saves state
// - Emits SPAWN_MANIFEST: <path> when a subagent is needed, then exits

import { readFile, writeFile, cp, mkdir } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadState, saveState, defaultTask, defaultRun, updateStageStatus, isRunCompleted, STAGE_ORDER } from './workflowState.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { buildTestPlanPrompt, buildTestPlanManifest } from './testPlanBuilder.mjs'
import { buildRubrics, formatReviewPrompt } from './reviewRubrics.mjs'
import { buildObjectManifest } from './objectManifest.mjs'
import { buildExecutionPlan, buildScenarioPrompt, buildScenarioManifest } from './scenarioRunner.mjs'
import { readLessonsForPropagation, buildLessonEntry, buildFinalLessonsFile } from './learningCapture.mjs'
import { initProgressFile, updateProgressFile } from './progressTracker.mjs'
import { readJson, writeJson, nowIso } from '../../../../lib/json-io.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

const BROWSER_REF = `Available $B commands:
- goto <url> — navigate to URL
- snapshot — get page accessibility snapshot (text representation)
- click <selector> — click an element
- fill <selector> <value> — fill an input field
- select <selector> <value> — select dropdown option
- screenshot [filename] — take a screenshot
- wait <ms> — wait for specified milliseconds
- type <text> — type text with keyboard
- press <key> — press a keyboard key
- upload <selector> <filepath> — upload a file
- js <expression> — evaluate JavaScript in page context
- tabs — list open browser tabs
- cookies — list cookies`

// Parse CLI args
function parseArgs(argv) {
  const [stage, runDir, ...rest] = argv
  const opts = { stage, runDir }
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '--qa-plan') { opts.qaPlan = rest[++i] }
    else if (rest[i] === '--env-url') { opts.envUrl = rest[++i] }
    else if (rest[i] === '--user') { opts.user = rest[++i] }
    else if (rest[i] === '--create-objects') { opts.createObjects = true }
    else if (rest[i] === '--scenario-timeout') { opts.scenarioTimeout = Number(rest[++i]) || 10 }
  }
  return opts
}

// Signal that a spawn manifest is ready (orchestrator will handle dispatch)
class SpawnSignal {
  constructor(manifestPath) { this.manifestPath = manifestPath }
}

// --- Stage implementations ---

async function runInit(state, opts) {
  const { task, run } = state
  if (task.stages.init.status === 'completed') return state

  const updatedTask = updateStageStatus(task, 'init', 'in_progress')

  // Copy QA plan to context/
  const contextDir = join(opts.runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  if (opts.qaPlan) {
    await cp(opts.qaPlan, join(contextDir, 'qa_plan_input.md'))
  }

  // Write environment.json
  await writeJson(join(contextDir, 'environment.json'), {
    url: opts.envUrl || task.env_url,
    user: opts.user || task.user,
    project: task.run_id,
    headless: task.flags?.headless ?? true,
  })

  // Create screenshots dir
  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })

  const completed = updateStageStatus(updatedTask, 'init', 'completed')
  const updatedRun = { ...run, init_completed_at: nowIso() }
  return { ...state, task: completed, run: updatedRun }
}

async function runTestPlan(state, opts) {
  const { task, run } = state
  if (task.stages.test_plan.status === 'completed') return state

  // Read QA plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)

  // Read env info
  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // Build prompt and manifest
  const prompt = buildTestPlanPrompt(parsedPlan, envInfo, BROWSER_REF)
  const manifest = buildTestPlanManifest(opts.runDir, prompt)

  // Write manifest
  const manifestPath = join(opts.runDir, 'spawn_manifest_test_plan.json')
  await writeJson(manifestPath, manifest)

  const updatedTask = updateStageStatus(task, 'test_plan', 'in_progress')
  const updatedRun = {
    ...run,
    spawn_history: [...run.spawn_history, { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' }],
  }

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw new SpawnSignal(manifestPath)
}

async function runReview(state, opts) {
  const { task, run } = state
  if (task.stages.review.status === 'completed') return state

  const testPlanPath = join(opts.runDir, 'test_plan.md')
  const testPlanText = await readFile(testPlanPath, 'utf8')

  const rubrics = buildRubrics()
  const prompt = formatReviewPrompt(rubrics, testPlanText)

  const manifest = {
    requests: [{
      openclaw: {
        agentName: 'qa-test-reviewer',
        args: {
          label: 'test-plan-review',
          task: prompt,
          output_file: join(opts.runDir, 'review_result.md'),
          output_format: 'markdown',
        },
      },
    }],
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_review.json')
  await writeJson(manifestPath, manifest)

  const updatedTask = updateStageStatus(task, 'review', 'in_progress')
  const updatedRun = {
    ...run,
    spawn_history: [...run.spawn_history, { stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' }],
  }

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw new SpawnSignal(manifestPath)
}

async function runObjectCreation(state, opts) {
  const { task, run } = state
  if (task.stages.object_creation.status === 'completed' || task.stages.object_creation.status === 'skipped') {
    return state
  }

  // Check if object creation is enabled
  if (!task.flags?.create_objects) {
    const updatedTask = updateStageStatus(task, 'object_creation', 'skipped')
    return { ...state, task: updatedTask }
  }

  // Load test plan JSON for object inventory
  const testPlanJson = await readJson(join(opts.runDir, 'test_plan.json'), { scenarios: [] })
  const { objects, total } = buildObjectManifest(testPlanJson.scenarios || [])

  if (total === 0) {
    const updatedTask = updateStageStatus(task, 'object_creation', 'skipped')
    return { ...state, task: updatedTask }
  }

  // Write object manifest
  await writeJson(join(opts.runDir, 'object_manifest.json'), { objects, total })

  // Build spawn manifest for object creation
  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})
  const manifest = {
    requests: objects.map((obj, i) => ({
      openclaw: {
        agentName: 'qa-object-creator',
        args: {
          label: `create-object-${i + 1}`,
          task: `Create test object: ${obj.object_type} "${obj.object_name}"\nSteps: ${obj.creation_steps}\nSave to: ${obj.save_location}\nEnvironment: ${envInfo.url}\nUser: ${envInfo.user}`,
          output_file: join(opts.runDir, `object_result_${i + 1}.json`),
          output_format: 'json',
        },
      },
    })),
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
  await writeJson(manifestPath, manifest)

  const updatedTask = updateStageStatus(task, 'object_creation', 'in_progress')
  await saveState({ ...state, task: updatedTask })
  throw new SpawnSignal(manifestPath)
}

async function runExecution(state, opts) {
  const { task, run } = state
  if (task.stages.execution.status === 'completed') return state

  // Load test plan for scenarios
  const testPlanJson = await readJson(join(opts.runDir, 'test_plan.json'), { scenarios: [] })
  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // If scenarios not yet in task, populate them
  let updatedTask = task
  if (task.scenarios.length === 0 && testPlanJson.scenarios) {
    updatedTask = {
      ...task,
      scenarios: testPlanJson.scenarios.map((s) => ({
        id: s.id,
        title: s.title,
        priority: s.priority,
        status: 'pending',
        steps_total: s.steps?.length || 0,
        steps_pass: 0,
        lessons_captured: 0,
        screenshots: [],
      })),
    }
  }

  updatedTask = updateStageStatus(updatedTask, 'execution', 'in_progress')

  // Find next pending/error scenario
  const { testable } = buildExecutionPlan(testPlanJson.scenarios || [])
  const nextScenario = testable.find((s) => {
    const taskScenario = updatedTask.scenarios.find((ts) => ts.id === s.id)
    return taskScenario && (taskScenario.status === 'pending' || taskScenario.status === 'error')
  })

  if (!nextScenario) {
    // All scenarios done
    const completedTask = updateStageStatus(updatedTask, 'execution', 'completed')
    const updatedRun = { ...run, execution_completed_at: nowIso() }
    return { ...state, task: completedTask, run: updatedRun }
  }

  // Read lessons for propagation
  const lessonsText = await readLessonsForPropagation(join(opts.runDir, 'lessons_learned.md'))

  // Build prompt and manifest for next scenario
  const prompt = buildScenarioPrompt(nextScenario, envInfo, lessonsText, BROWSER_REF)
  const manifest = buildScenarioManifest(opts.runDir, nextScenario, prompt)

  const manifestPath = join(opts.runDir, `spawn_manifest_exec_${nextScenario.id}.json`)
  await writeJson(manifestPath, manifest)

  const updatedRun = {
    ...run,
    spawn_history: [
      ...run.spawn_history,
      { stage: 'execution', scenario_id: nextScenario.id, subagent: 'qa-scenario-executor', status: 'pending' },
    ],
  }

  // Init progress file if first scenario
  const progressPath = join(opts.runDir, 'test_progress.md')
  const progressExists = await readJson(progressPath, null).then(() => true).catch(() => false)
  if (!progressExists) {
    try {
      await readFile(progressPath, 'utf8')
    } catch {
      await initProgressFile(progressPath, {
        url: envInfo.url,
        user: envInfo.user,
        date: new Date().toISOString().slice(0, 10),
      })
    }
  }

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw new SpawnSignal(manifestPath)
}

async function runLearning(state, opts) {
  const { task, run } = state
  if (task.stages.learning.status === 'completed') return state

  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // Collect all lesson entries from scenario results
  const lessonEntries = []
  for (const scenario of task.scenarios) {
    if (scenario.lessons_captured > 0 || scenario.status !== 'pending') {
      lessonEntries.push(buildLessonEntry({
        id: scenario.id,
        title: scenario.title,
        priority: scenario.priority,
        status: scenario.status,
        knowledgeRequired: scenario.knowledge_required || '',
        lessons: scenario.lessons || [],
      }))
    }
  }

  // Build final lessons file
  const finalLessons = buildFinalLessonsFile(
    { url: envInfo.url, application: envInfo.project, feature: task.run_id },
    lessonEntries,
  )
  await writeFile(join(opts.runDir, 'lessons_learned.md'), finalLessons, 'utf8')

  // Build run summary
  const counts = task.scenarios.reduce(
    (acc, s) => {
      acc[s.status] = (acc[s.status] || 0) + 1
      return acc
    },
    {},
  )

  const updatedTask = updateStageStatus(task, 'learning', 'completed')
  const updatedRun = {
    ...run,
    learning_completed_at: nowIso(),
    summary: {
      total_scenarios: task.scenarios.length,
      pass: counts.pass || 0,
      fail: counts.fail || 0,
      blocked: counts.blocked || 0,
      error: counts.error || 0,
      lessons_captured: lessonEntries.length,
      duration_minutes: Math.round((Date.now() - new Date(run.started_at).getTime()) / 60000),
    },
  }

  return { ...state, task: { ...updatedTask, status: 'completed' }, run: updatedRun }
}

// --- Main dispatch ---

const STAGE_HANDLERS = {
  init: runInit,
  test_plan: runTestPlan,
  review: runReview,
  object_creation: runObjectCreation,
  execution: runExecution,
  learning: runLearning,
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (!opts.stage || !opts.runDir) {
    console.error('Usage: runStage.mjs <stage> <runDir> [options]')
    process.exit(1)
  }

  const handler = STAGE_HANDLERS[opts.stage]
  if (!handler) {
    console.error(`Unknown stage: ${opts.stage}`)
    process.exit(1)
  }

  let state = await loadState(opts.runDir, {
    runId: process.env.RUN_ID || 'unknown',
    qaPlanPath: opts.qaPlan || process.env.QA_PLAN || '',
    envUrl: opts.envUrl || process.env.ENV_URL || '',
    user: opts.user || process.env.QA_BROWSER_TEST_USER || '',
    flags: {
      createObjects: opts.createObjects || process.env.CREATE_OBJECTS === 'true',
      headless: process.env.GSTACK_BROWSE_HEADLESS !== 'false',
    },
  })

  // Check if already completed
  if (isRunCompleted(state.task)) {
    console.log(`Run ${state.task.run_id} is already completed.`)
    return
  }

  try {
    state = await handler(state, opts)
    await saveState(state)
  } catch (err) {
    if (err instanceof SpawnSignal) {
      console.log(`SPAWN_MANIFEST: ${err.manifestPath}`)
      return
    }
    throw err
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}
