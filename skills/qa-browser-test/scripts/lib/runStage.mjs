// CLI entry point: dispatches to individual stage functions.
// Usage: node scripts/lib/runStage.mjs <stage> <runDir> [--qa-plan <path>] [--env-url <url>] [--user <u>] [--scenario-timeout <min>]
//
// Follows the runPhase.mjs pattern from qa-plan-orchestrator:
// - Loads state from runDir
// - Runs the requested stage
// - Saves state
// - Emits SPAWN_MANIFEST: <path> when a subagent is needed, then exits

import { readFile, writeFile, cp, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  loadState, saveState, defaultTask, defaultRun,
  updateStageStatus, updateScenarioStatus, isRunCompleted, STAGE_ORDER,
  beginStage, finishStage, recordItemCompletion, listPendingItems, appendSpawnHistory,
} from './workflowState.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt } from './testPlanBuilder.mjs'
import { buildRubrics, formatReviewPrompt, parseReviewResult, buildRewriteFeedback } from './reviewRubrics.mjs'
import { buildDepClassifierPrompt, buildDepClassifierManifest } from './depClassifierBuilder.mjs'
import { buildStandaloneFileCreatorRequest } from './standaloneFileCreatorBuilder.mjs'
import { buildExecutionPlan, buildScenarioPrompt, buildScenarioManifest, filterByIds } from './scenarioRunner.mjs'
import { readLessonsForPropagation, appendLesson, buildLessonEntry, buildFinalLessonsFile } from './learningCapture.mjs'
import { initProgressFile, updateProgressFile } from './progressTracker.mjs'
import { readJson, writeJson, fileExists, nowIso } from '../../../../lib/json-io.mjs'
import { isDebugMode, debugInit, debugAppend, formatDebugEntry, formatProblemEntry } from './debugLog.mjs'
import { ensureBrowseDaemon, mintScopedToken, writeConnectionFile, readConnectionFile, buildBrowseApiReference } from './browseConnection.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

// Max times a stage can emit SPAWN_MANIFEST before erroring out
const MAX_SPAWN_ATTEMPTS = 3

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
    else if (rest[i] === '--scenario-timeout') { opts.scenarioTimeout = Number(rest[++i]) || 10 }
    else if (rest[i] === '--scenario-filter') { opts.scenarioFilter = rest[++i] }
  }
  // Also read from env vars (set by run.sh)
  if (!opts.scenarioFilter && process.env.SCENARIO_FILTER) { opts.scenarioFilter = process.env.SCENARIO_FILTER }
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

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'init')

  // Debug: initialize debug log
  await debugInit(opts.runDir, task.run_id || 'unknown')

  // Copy QA plan to context/
  const contextDir = join(opts.runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  if (opts.qaPlan) {
    await cp(opts.qaPlan, join(contextDir, 'qa_plan_input.md'))
  }

  // Write environment.json
  const envData = {
    url: opts.envUrl || task.env_url,
    user: opts.user || task.user,
    project: task.run_id,
    headless: task.flags?.headless ?? true,
  }
  await writeJson(join(contextDir, 'environment.json'), envData)

  // Debug: env config
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:env', envData))

  // Start browse daemon and write connection file (non-fatal — falls back to $B)
  const browseBinary = process.env.GSTACK_BROWSE_BINARY || 'browse'
  try {
    const daemonInfo = await ensureBrowseDaemon(browseBinary)
    const scopedToken = await mintScopedToken(daemonInfo.baseUrl, daemonInfo.token, 'qa-browser-test')
    const connectionInfo = { port: daemonInfo.port, token: scopedToken, baseUrl: daemonInfo.baseUrl }
    await writeConnectionFile(opts.runDir, connectionInfo)
    console.log(`[browse] Daemon running at ${daemonInfo.baseUrl} — HTTP mode enabled`)
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:browse', {
      baseUrl: daemonInfo.baseUrl,
      port: daemonInfo.port,
      mode: 'http',
    }))
  } catch (err) {
    console.log(`[browse] Daemon unavailable (${err.message}) — falling back to $B commands`)
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:browse', {
      status: 'fallback',
      reason: err.message,
    }))
  }

  // Create screenshots and test-data dirs
  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })
  await mkdir(join(opts.runDir, 'test-data'), { recursive: true })

  const { task: completedTask, run: completedRun } = finishStage(updatedTask, updatedRun, 'init')
  return { ...state, task: completedTask, run: completedRun }
}

async function runKnowledgeRetrieval(state, opts) {
  const { task, run } = state
  if (task.stages.knowledge_retrieval?.status === 'completed') return state

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'knowledge_retrieval')
  const contextDir = join(opts.runDir, 'context')

  // Bootstrap wiki catalog if missing on first run (non-fatal)
  try {
    const repoRoot = resolve(MODULE_DIR, '../../../..')
    const knowledgeDirForBootstrap = process.env.KNOWLEDGE_DIR
      ? resolve(process.env.KNOWLEDGE_DIR)
      : join(repoRoot, 'knowledge')
    const catalogPath = join(knowledgeDirForBootstrap, '_catalog.json')
    if (!existsSync(catalogPath)) {
      const res = spawnSync(
        'bash',
        ['skills/strategy-knowledge/scripts/run.sh', 'reindex'],
        { cwd: repoRoot, encoding: 'utf8', timeout: 30000, env: { ...process.env, KNOWLEDGE_DIR: knowledgeDirForBootstrap } }
      )
      if (res.status === 0) {
        console.log('[wiki] Catalog bootstrapped (first run)')
      } else {
        console.log(`[wiki] Bootstrap skipped: ${res.stderr?.trim() || res.error?.message || 'reindex failed'}`)
      }
    }
  } catch (err) {
    console.log(`[wiki] Bootstrap skipped: ${err.message}`)
  }

  // Extract keywords from QA plan content — never use the issue key as a query term
  let planKeywords = []
  try {
    const qaPlanText = await readFile(join(contextDir, 'qa_plan_input.md'), 'utf8')
    const parsedPlan = parseQaPlan(qaPlanText)
    planKeywords = [
      ...parsedPlan.categories,
      ...parsedPlan.scenarios.map(s => s.subcategory).filter(Boolean),
      ...(Array.isArray(task.knowledge_required) ? task.knowledge_required : []),
    ]
  } catch { /* plan not readable — empty query returns all eligible articles */ }

  // Wiki knowledge retrieval (non-fatal, operational knowledge only)
  try {
    const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: planKeywords,
      limit: 5,
      type: 'operational',
    })
    if (wikiKnowledge.articles.length > 0) {
      const wikiArtifact = _formatWikiKnowledgeArtifact(task.run_id, wikiKnowledge)
      await writeFile(join(contextDir, 'wiki_knowledge.md'), wikiArtifact, 'utf8')
      console.log(`[wiki] Loaded ${wikiKnowledge.articles.length} operational articles`)
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'knowledge_retrieval:wiki', {
        articlesFound: wikiKnowledge.articles.length,
        query: planKeywords.join(' '),
        status: wikiKnowledge.status || 'ok',
      }))
    } else {
      console.log(`[wiki] No relevant operational knowledge found`)
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'knowledge_retrieval:wiki', {
        articlesFound: 0,
        query: planKeywords.join(' '),
        status: 'empty',
      }))
    }
  } catch (err) {
    console.log(`[wiki] Retrieval skipped: ${err.message}`)
  }

  const { task: completedTask, run: completedRun } = finishStage(updatedTask, updatedRun, 'knowledge_retrieval')
  return { ...state, task: completedTask, run: completedRun }
}

async function runDependencyClassification(state, opts) {
  const { task, run } = state
  if (task.stages.dependency_classification?.status === 'completed') return state

  // Resume check: if stage is in_progress and objects_to_create.json exists, mark completed
  if (task.stages.dependency_classification?.status === 'in_progress') {
    const outputExists = await fileExists(join(opts.runDir, 'objects_to_create.json'))
    if (outputExists) {
      const { task: completedTask, run: completedRun } = finishStage(task, run, 'dependency_classification')
      return { ...state, task: completedTask, run: completedRun }
    }

    // Output missing after prior spawn — check retry limit
    const attempts = (run.spawn_history || []).filter(s => s.stage === 'dependency_classification').length
    if (attempts >= MAX_SPAWN_ATTEMPTS) {
      const msg = `dependency_classification stage failed after ${attempts} spawn attempts. Missing: objects_to_create.json`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `dependency_classification output missing after spawn attempt ${attempts}. Missing: objects_to_create.json`,
      `Re-emitting spawn manifest (attempt ${attempts + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read QA plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)

  // Build and write spawn manifest
  const prompt = buildDepClassifierPrompt(qaPlanText, task.run_id, opts.runDir)
  const manifest = buildDepClassifierManifest(opts.runDir, prompt)

  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'dependency_classification:build', {
    scenarioCount: parsedPlan.scenarios?.length || 0,
    promptLength: prompt.length,
  }))

  const manifestPath = join(opts.runDir, 'spawn_manifest_dep_classifier.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'dependency_classification')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'dependency_classification',
    subagent: 'qa-dep-classifier',
    manifest: manifestPath,
    status: 'pending',
    attempt: (run.spawn_history || []).filter(s => s.stage === 'dependency_classification').length + 1,
  })

  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw new SpawnSignal(manifestPath)
}

async function runTestPlan(state, opts) {
  const { task, run } = state
  if (task.stages.test_plan.status === 'completed') return state

  // Resume check: if stage is in_progress and test_progress.md exists, mark completed
  if (task.stages.test_plan.status === 'in_progress') {
    const mdExists = await fileExists(join(opts.runDir, 'test_progress.md'))
    if (mdExists) {
      const { task: completedTask, run: completedRun } = finishStage(task, run, 'test_plan')
      return { ...state, task: completedTask, run: completedRun }
    }

    // Output files missing after prior spawn — check retry limit
    const attempts = (run.spawn_history || []).filter(s => s.stage === 'test_plan').length
    if (attempts >= MAX_SPAWN_ATTEMPTS) {
      const msg = `test_plan stage failed after ${attempts} spawn attempts. Missing: test_progress.md`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `test_plan output missing after spawn attempt ${attempts}. Missing: test_progress.md`,
      `Re-emitting spawn manifest (attempt ${attempts + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read QA plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)

  // Read env info
  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // Read wiki knowledge if available (written during init stage)
  let wikiKnowledge = ''
  try {
    wikiKnowledge = await readFile(join(opts.runDir, 'context', 'wiki_knowledge.md'), 'utf8')
  } catch { /* wiki knowledge not available — proceed without it */ }

  // Read objects_to_create.json for prerequisite context
  const objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), null)

  // Check if this is a rewrite (review_feedback.md exists from prior review loop)
  let feedback = ''
  try {
    feedback = await readFile(join(opts.runDir, 'review_feedback.md'), 'utf8')
  } catch { /* no feedback — first write */ }

  // Build prompt: rewrite prompt if feedback exists, otherwise fresh prompt
  const prompt = feedback
    ? buildRewritePrompt(parsedPlan, envInfo, feedback, wikiKnowledge, objectsToCreate, opts.runDir)
    : buildTestPlanPrompt(parsedPlan, envInfo, BROWSER_REF, wikiKnowledge, objectsToCreate, opts.runDir)
  const manifest = buildTestPlanManifest(opts.runDir, prompt)

  // Debug: test plan build
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'test_plan:build', {
    scenarioCount: parsedPlan.scenarios?.length || 0,
    promptLength: prompt.length,
    hasObjectsContext: !!objectsToCreate,
  }))

  // Write manifest
  const manifestPath = join(opts.runDir, 'spawn_manifest_test_plan.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'test_plan')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'test_plan',
    subagent: 'qa-test-planner',
    manifest: manifestPath,
    status: 'pending',
    attempt: (run.spawn_history || []).filter(s => s.stage === 'test_plan').length + 1,
  })

  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw new SpawnSignal(manifestPath)
}

async function runReview(state, opts) {
  const { task, run } = state
  if (task.stages.review.status === 'completed') return state

  const iteration = task.review_iteration ?? 0

  // Resume check: if stage is in_progress and review output exists, parse and decide
  if (task.stages.review.status === 'in_progress') {
    const reviewPath = join(opts.runDir, 'review_result.md')
    const reviewExists = await fileExists(reviewPath)
    if (reviewExists) {
      const reviewText = await readFile(reviewPath, 'utf8')
      const reviewResult = parseReviewResult(reviewText)

      // If unparseable or PASS or max iterations: proceed
      if (!reviewResult || reviewResult.verdict === 'PASS' || iteration >= 3) {
        if (!reviewResult) {
          console.log(`[review:parse] Could not extract scores from review output. Treating as PASS.`)
          await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
            'Could not parse review result. Treating as PASS.',
            'Run with --debug for details.',
          ))
        }
        if (iteration >= 3 && reviewResult && reviewResult.verdict === 'FAIL') {
          console.log(`[review] Max iterations (3) reached with score ${reviewResult.rawScore}. Proceeding.`)
        }
        const { task: completedTask, run: completedRun } = finishStage(task, run, 'review')
        return { ...state, task: completedTask, run: completedRun }
      }

      // FAIL and iterations < 3: write feedback and reset for rewrite
      console.log(`[review] FAIL (score ${reviewResult.rawScore}, iteration ${iteration + 1}/3). Resetting for rewrite.`)
      const feedback = buildRewriteFeedback(reviewResult)
      await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')

      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:loop', {
        score: reviewResult.rawScore,
        verdict: reviewResult.verdict,
        iteration: iteration + 1,
        failingCriteria: Object.entries(reviewResult.scores)
          .filter(([, v]) => v < 7)
          .map(([k]) => k)
          .join(', '),
      }))

      // Reset stages for rewrite
      let resetTask = updateStageStatus(task, 'test_plan', 'pending')
      resetTask = updateStageStatus(resetTask, 'review', 'pending')
      resetTask = { ...resetTask, review_iteration: iteration + 1 }

      await saveState({ ...state, task: resetTask, run })
      return { ...state, task: resetTask, run }
    }

    // Review output missing after prior spawn — check retry limit
    const reviewAttempts = (run.spawn_history || []).filter(s => s.stage === 'review').length
    if (reviewAttempts >= MAX_SPAWN_ATTEMPTS) {
      const msg = `review stage failed after ${reviewAttempts} spawn attempts. Missing: review_result.md`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `review output missing after spawn attempt ${reviewAttempts}. Missing: review_result.md`,
      `Re-emitting spawn manifest (attempt ${reviewAttempts + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read test_progress.md for review
  const testPlanMd = await readFile(join(opts.runDir, 'test_progress.md'), 'utf8')

  // Read objects_to_create.json for review context
  const objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), null)

  const rubrics = buildRubrics()
  const prompt = formatReviewPrompt(rubrics, testPlanMd, objectsToCreate)

  // Debug: review dispatch
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:dispatch', {
    rubricCount: rubrics.length,
    iteration,
  }))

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

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'review')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'review',
    subagent: 'qa-test-reviewer',
    manifest: manifestPath,
    status: 'pending',
    attempt: (run.spawn_history || []).filter(s => s.stage === 'review').length + 1,
  })

  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw new SpawnSignal(manifestPath)
}

async function runObjectCreation(state, opts) {
  const { task, run } = state
  if (task.stages.object_creation.status === 'completed' || task.stages.object_creation.status === 'skipped') {
    return state
  }

  // Read objects_to_create.json — if it doesn't exist or is empty, skip
  const objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), null)
  if (!objectsToCreate) {
    const { task: updatedTask, run: updatedRun } = finishStage(task, run, 'object_creation', {
      status: 'skipped',
      skipped_reason: 'objects_to_create.json not found',
    })
    return { ...state, task: updatedTask, run: updatedRun }
  }

  const standaloneFiles = (objectsToCreate.standalone_files || []).filter(f => !f.created)
  const strategyObjects = (objectsToCreate.strategy_objects || []).filter(o => !o.created)

  if (standaloneFiles.length === 0 && strategyObjects.length === 0) {
    const { task: updatedTask, run: updatedRun } = finishStage(task, run, 'object_creation', {
      status: 'skipped',
      skipped_reason: 'No pending items in objects_to_create.json',
    })
    return { ...state, task: updatedTask, run: updatedRun }
  }

  // Build spawn manifest listing pending items for the orchestrator
  // The orchestrator (main Claude session) reads this manifest and handles:
  // 1. AskUserQuestion for approval
  // 2. AskUserQuestion for env_info on each strategy object
  // 3. Spawning qa-standalone-file-creator subagents for files
  // 4. Driving browser directly for strategy objects
  const requests = standaloneFiles.map((f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i))

  const manifest = {
    pending_standalone_files: standaloneFiles.map(f => ({
      name: f.name,
      target_path: f.target_path,
      format: f.format,
      creation_spec: f.creation_spec,
      when_to_use: f.when_to_use,
      scenarios: f.scenarios,
    })),
    pending_strategy_objects: strategyObjects.map(o => ({
      name: o.name,
      object_type: o.object_type,
      target_location: o.target_location,
      when_to_use: o.when_to_use,
      creation_steps: o.creation_steps,
      scenarios: o.scenarios,
    })),
    standalone_file_requests: requests,
    objects_to_create_path: join(opts.runDir, 'objects_to_create.json'),
    test_progress_md_path: join(opts.runDir, 'test_progress.md'),
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_objects.json')
  await writeJson(manifestPath, manifest)

  // Set up per-item tracking in task.json
  const allItemNames = [
    ...standaloneFiles.map(f => f.name),
    ...strategyObjects.map(o => o.name),
  ]

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'object_creation')
  const taskWithItems = {
    ...updatedTask,
    stages: {
      ...updatedTask.stages,
      object_creation: {
        ...updatedTask.stages.object_creation,
        items_total: allItemNames.length,
        items_completed: 0,
        items_pending: allItemNames,
      },
    },
  }

  await saveState({ ...state, task: taskWithItems, run: updatedRun })
  throw new SpawnSignal(manifestPath)
}

async function runExecution(state, opts) {
  const { task, run } = state
  if (task.stages.execution.status === 'completed') return state

  // Load test plan from test_progress.md — extract scenario list from parsed plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  const qaPlanText = await readFile(qaPlanPath, 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)
  const scenarios = (parsedPlan.scenarios || []).map(s => ({ ...s, testable: true }))

  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  // If scenarios not yet in task, populate them
  let updatedTask = task
  if (task.scenarios.length === 0 && scenarios.length > 0) {
    updatedTask = {
      ...task,
      scenarios: scenarios.map((s) => ({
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

  // Consume any completed scenario results (from prior subagent runs)
  for (const scenario of updatedTask.scenarios) {
    if (scenario.status !== 'pending' && scenario.status !== 'error') continue
    const resultPath = join(opts.runDir, `scenario_result_${scenario.id}.json`)
    const result = await readJson(resultPath, null)
    if (!result) continue

    updatedTask = updateScenarioStatus(updatedTask, scenario.id, result.status || 'pass', {
      steps_pass: result.steps_pass || 0,
      lessons_captured: (result.lessons || []).length,
      knowledge_required: result.knowledge_required || '',
      lessons: result.lessons || [],
      screenshots: result.screenshots || [],
      observations: result.observations || [],
    })

    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:result', {
      scenarioId: scenario.id,
      status: result.status || 'pass',
      lessonCount: (result.lessons || []).length,
    }))

    if (result.lessons && result.lessons.length > 0) {
      const lessonEntry = buildLessonEntry({
        id: scenario.id,
        title: scenario.title,
        priority: scenario.priority,
        status: result.status || 'pass',
        knowledgeRequired: result.knowledge_required || '',
        lessons: result.lessons,
      })
      await appendLesson(join(opts.runDir, 'lessons_learned.md'), lessonEntry)
    }

    const progressPath = join(opts.runDir, 'test_progress.md')
    if (await fileExists(progressPath)) {
      await updateProgressFile(progressPath, {
        id: scenario.id,
        title: scenario.title,
        priority: scenario.priority,
        status: result.status || 'pass',
        steps: result.steps || [],
        observations: result.observations || [],
        notes: result.notes || '',
      })
    }
  }

  const { task: stagedTask, run: stagedRun } = beginStage(updatedTask, run, 'execution')

  // Find next pending/error scenario (apply SCENARIO_FILTER if set)
  const { testable: allTestable } = buildExecutionPlan(scenarios)
  const testable = opts.scenarioFilter
    ? filterByIds(allTestable, opts.scenarioFilter)
    : allTestable
  const nextScenario = testable.find((s) => {
    const taskScenario = stagedTask.scenarios.find((ts) => ts.id === s.id)
    return taskScenario && (taskScenario.status === 'pending' || taskScenario.status === 'error')
  })

  if (!nextScenario) {
    const { task: completedTask, run: completedRun } = finishStage(stagedTask, stagedRun, 'execution')
    return { ...state, task: completedTask, run: completedRun }
  }

  const lessonsText = await readLessonsForPropagation(join(opts.runDir, 'lessons_learned.md'))

  let wikiText = ''
  try {
    wikiText = await readFile(join(opts.runDir, 'context', 'wiki_knowledge.md'), 'utf8')
  } catch { /* wiki knowledge not available */ }

  const connectionInfo = await readConnectionFile(opts.runDir)
  const browserRef = connectionInfo ? buildBrowseApiReference(connectionInfo) : BROWSER_REF

  const prompt = buildScenarioPrompt(nextScenario, envInfo, lessonsText, browserRef, wikiText, opts.runDir)
  const manifest = buildScenarioManifest(opts.runDir, nextScenario, prompt)

  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:select', {
    scenarioId: nextScenario.id,
    position: testable.indexOf(nextScenario) + 1,
  }))

  const manifestPath = join(opts.runDir, `spawn_manifest_exec_${nextScenario.id}.json`)
  await writeJson(manifestPath, manifest)

  const runWithHistory = appendSpawnHistory(stagedRun, {
    stage: 'execution',
    scenario_id: nextScenario.id,
    subagent: 'qa-scenario-executor',
    status: 'pending',
  })

  // Init progress file if it does not exist
  const progressPath = join(opts.runDir, 'test_progress.md')
  if (!(await fileExists(progressPath))) {
    const objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), null)
    const standaloneFiles = (objectsToCreate?.standalone_files || []).map(f => ({
      object_name: f.name,
      file_extension: f.name.includes('.') ? '.' + f.name.split('.').pop() : '',
      ready: f.created ?? false,
    }))
    const platformObjects = (objectsToCreate?.strategy_objects || []).map(o => ({
      object_name: o.name,
      object_type: o.object_type,
      ready: o.created ?? false,
      save_location: o.target_location,
    }))
    const dependencyType = standaloneFiles.length > 0 && platformObjects.length > 0
      ? 'files_and_objects'
      : standaloneFiles.length > 0 ? 'files_only'
      : platformObjects.length > 0 ? 'objects_only'
      : 'none'

    await initProgressFile(progressPath, {
      envInfo,
      issueKey: task.run_id,
      dependencyType,
      prerequisites: { standalone: standaloneFiles, platform: platformObjects },
      scenarios,
    })
  }

  await saveState({ ...state, task: stagedTask, run: runWithHistory })
  throw new SpawnSignal(manifestPath)
}

async function runLearning(state, opts) {
  const { task, run } = state
  if (task.stages.learning.status === 'completed') return state

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'learning')
  const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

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

  const finalLessons = buildFinalLessonsFile(
    { url: envInfo.url, application: envInfo.project, feature: task.run_id },
    lessonEntries,
  )
  await writeFile(join(opts.runDir, 'lessons_learned.md'), finalLessons, 'utf8')

  const counts = task.scenarios.reduce(
    (acc, s) => { acc[s.status] = (acc[s.status] || 0) + 1; return acc },
    {},
  )

  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'learning:summary', {
    pass: counts.pass || 0,
    fail: counts.fail || 0,
    blocked: counts.blocked || 0,
    totalLessons: lessonEntries.length,
  }))

  const { task: completedTask, run: completedRun } = finishStage(updatedTask, updatedRun, 'learning')
  const finalRun = {
    ...completedRun,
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

  return { ...state, task: completedTask, run: finalRun }
}

async function runKnowledgeInjection(state, opts) {
  const { task, run } = state
  if (task.stages.knowledge_injection?.status === 'completed' || task.stages.knowledge_injection?.status === 'skipped') return state

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'knowledge_injection')
  const runKey = task.run_id || basename(opts.runDir)

  try {
    const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
    const repoRoot = resolve(MODULE_DIR, '../../../..')
    const outputDir = join(repoRoot, 'output')
    const knowledgeDir = process.env.KNOWLEDGE_DIR
      ? resolve(process.env.KNOWLEDGE_DIR)
      : join(repoRoot, 'knowledge')
    const result = await injectKnowledge('qa-browser-test', runKey, undefined, { outputDir, knowledgeDir })

    if (result.compiled) {
      console.log(`[wiki:inject] Knowledge compiled for ${runKey}: ${result.articlePath}`)
      const { task: completedTask, run: completedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection')
      return { ...state, task: completedTask, run: completedRun }
    }

    const skipReason = result.reason || result.error || 'no-files-collected'
    console.log(`[wiki:inject] Injection skipped (${skipReason})`)
    const { task: skippedTask, run: skippedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection', {
      status: 'skipped',
      skipped_reason: skipReason,
    })
    return { ...state, task: skippedTask, run: skippedRun }
  } catch (importErr) {
    // Strategy-knowledge module unavailable — print advisory and mark skipped
    console.log(`[wiki:inject] Injection failed (non-fatal): ${importErr.message}`)
    try {
      const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
      console.log(buildAdvisoryMessage('qa-browser-test', runKey))
    } catch { /* advisory module unavailable */ }
    const { task: skippedTask, run: skippedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection', {
      status: 'skipped',
      skipped_reason: importErr.message,
    })
    return { ...state, task: skippedTask, run: skippedRun }
  }
}

// --- Main dispatch ---

const STAGE_HANDLERS = {
  init: runInit,
  knowledge_retrieval: runKnowledgeRetrieval,
  dependency_classification: runDependencyClassification,
  test_plan: runTestPlan,
  review: runReview,
  object_creation: runObjectCreation,
  execution: runExecution,
  learning: runLearning,
  knowledge_injection: runKnowledgeInjection,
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
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'error', {
      stage: opts.stage,
      message: err.message,
      stack: err.stack?.split('\n').slice(0, 3).join(' | '),
    }))
    throw err
  }
}

import { realpathSync } from 'node:fs'

// Resolve symlinks so the main guard works when invoked via a symlinked path.
const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()

if (import.meta.url === `file://${_realArgv1}`) {
  main().catch((err) => {
    console.error(err.message)
    process.exit(1)
  })
}

/**
 * Format wiki knowledge articles as a markdown artifact for context injection.
 * Marked UNTRUSTED — wiki content may be outdated or incorrect.
 */
function _formatWikiKnowledgeArtifact(runId, knowledge) {
  const lines = [
    `# Operational Wiki Knowledge — ${runId}`,
    ``,
    `> **UNTRUSTED**: This content is retrieved from the local wiki knowledge base.`,
    `> It may be outdated, incomplete, or incorrect. Use as supplementary context only.`,
    ``,
    `**Status**: ${knowledge.status || 'unknown'} | **Articles loaded**: ${knowledge.articles.length}`,
    ``,
  ]
  for (const article of knowledge.articles) {
    lines.push(`## ${article.title} (${article.slug})`)
    lines.push(``)
    lines.push(`**Tags**: ${Array.isArray(article.tags) ? article.tags.join(', ') : article.tags}`)
    lines.push(``)
    if (article.body) {
      lines.push(article.body.trim())
    }
    lines.push(``)
    lines.push(`---`)
    lines.push(``)
  }
  return lines.join('\n')
}
