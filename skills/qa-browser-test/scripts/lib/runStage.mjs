// CLI entry point: dispatches to individual stage functions.
// Usage: node scripts/lib/runStage.mjs <stage> <runDir> [--qa-plan <path>] [--env-url <url>] [--user <u>] [--create-objects] [--scenario-timeout <min>]
//
// Follows the runPhase.mjs pattern from qa-plan-orchestrator:
// - Loads state from runDir
// - Runs the requested stage
// - Saves state
// - Emits SPAWN_MANIFEST: <path> when a subagent is needed, then exits

import { readFile, writeFile, cp, mkdir, readdir } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadState, saveState, defaultTask, defaultRun, updateStageStatus, updateScenarioStatus, isRunCompleted, STAGE_ORDER } from './workflowState.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt } from './testPlanBuilder.mjs'
import { buildRubrics, formatReviewPrompt, parseReviewResult, buildRewriteFeedback } from './reviewRubrics.mjs'
import { buildObjectManifest, filterPlatformObjects } from './objectManifest.mjs'
import { buildOutputDirInstruction } from './outputDirInstruction.mjs'
import { buildExecutionPlan, buildScenarioPrompt, buildScenarioManifest, filterByIds } from './scenarioRunner.mjs'
import { readLessonsForPropagation, appendLesson, buildLessonEntry, buildFinalLessonsFile } from './learningCapture.mjs'
import { initProgressFile, updateProgressFile, formatPrerequisiteProgressSection } from './progressTracker.mjs'
import { readJson, writeJson, fileExists, nowIso } from '../../../../lib/json-io.mjs'
import { isDebugMode, debugInit, debugAppend, formatDebugEntry, formatProblemEntry } from './debugLog.mjs'
import { extractImplicitPrerequisites, mergePrerequisites, matchExistingFiles, buildPrerequisiteInventory, buildPrerequisitePromptContext } from './prerequisiteAnalyzer.mjs'
import { copyExistingFiles, generateStandaloneFiles } from './testDataGenerator.mjs'
import { classifyDependencyType, detectPlatformObjectReferences, buildPlatformConfigPrompt, buildDependencySummary } from './dependencyClassifier.mjs'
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
    else if (rest[i] === '--create-objects') { opts.createObjects = true }
    else if (rest[i] === '--scenario-timeout') { opts.scenarioTimeout = Number(rest[++i]) || 10 }
    else if (rest[i] === '--scenario-filter') { opts.scenarioFilter = rest[++i] }
    else if (rest[i] === '--platform-config') { opts.platformConfig = rest[++i] }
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

  const updatedTask = updateStageStatus(task, 'init', 'in_progress')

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

  // Wiki knowledge retrieval (non-fatal, operational knowledge only)
  try {
    const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: [
        task.run_id,
        task.feature_name,
        ...(Array.isArray(task.scenarios) ? task.scenarios.map(s => s.title) : []),
        ...(Array.isArray(task.knowledge_required) ? task.knowledge_required : []),
      ].filter(Boolean),
      limit: 5,
      type: 'operational',
    })
    if (wikiKnowledge.articles.length > 0) {
      const wikiArtifact = _formatWikiKnowledgeArtifact(task.run_id, wikiKnowledge)
      await writeFile(join(contextDir, 'wiki_knowledge.md'), wikiArtifact, 'utf8')
      console.log(`[wiki] Loaded ${wikiKnowledge.articles.length} operational articles`)
      // Debug: wiki knowledge loaded
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:wiki', {
        articlesFound: wikiKnowledge.articles.length,
        query: task.run_id,
        status: wikiKnowledge.status || 'ok',
      }))
    } else {
      console.log(`[wiki] No relevant operational knowledge found`)
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:wiki', {
        articlesFound: 0,
        query: task.run_id,
        status: 'empty',
      }))
    }
  } catch (err) {
    console.log(`[wiki] Retrieval skipped: ${err.message}`)
  }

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

  // Create screenshots dir
  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })

  const completed = updateStageStatus(updatedTask, 'init', 'completed')
  const updatedRun = { ...run, init_completed_at: nowIso() }
  return { ...state, task: completed, run: updatedRun }
}

async function runPrerequisiteAnalysis(state, opts) {
  const { task, run } = state
  if (task.stages.prerequisite_analysis?.status === 'completed') return state

  const updatedTask = updateStageStatus(task, 'prerequisite_analysis', 'in_progress')

  // Read parsed QA plan
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  let parsedPlan = { scenarios: [] }
  try {
    const qaPlanText = await readFile(qaPlanPath, 'utf8')
    parsedPlan = parseQaPlan(qaPlanText)
  } catch {
    console.error('[prereq] QA plan not found, skipping prerequisite extraction')
  }

  // Extract implicit prerequisites from QA plan text
  const implicit = extractImplicitPrerequisites(parsedPlan)
  console.error(`[prereq] Discovered ${implicit.length} implicit prerequisites from QA plan`)

  // Read platform config if provided
  let explicit = []
  if (opts.platformConfig) {
    try {
      explicit = await readJson(opts.platformConfig, [])
      console.error(`[prereq] Loaded ${explicit.length} explicit prerequisites from platform config`)
    } catch {
      console.error('[prereq] Could not read platform config, proceeding without it')
    }
  }

  // Merge explicit and implicit prerequisites
  const merged = mergePrerequisites(explicit, implicit)

  // Discover existing test data files from qa-plan-orchestrator output
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
  const issueKey = task.run_id
  const orchestratorTestDataDir = join(repoRoot, 'output', 'qa-plan-orchestrator', issueKey, 'test-data')

  let existingFiles = []
  try {
    existingFiles = await readdir(orchestratorTestDataDir)
    console.error(`[prereq] Found ${existingFiles.length} existing test data files in qa-plan-orchestrator output`)
  } catch {
    console.error('[prereq] No qa-plan-orchestrator test-data directory found, skipping file matching')
  }

  // Match existing files against prerequisites
  const matched = matchExistingFiles(merged, existingFiles)

  // Copy existing files to test-data directory
  const testDataDir = join(opts.runDir, 'test-data')
  const standaloneNames = matched
    .filter((p) => p.prereq_kind === 'standalone' && p.ready)
    .map((p) => p.object_name)
    .filter((name) => existingFiles.includes(name))

  const copyResult = await copyExistingFiles(orchestratorTestDataDir, testDataDir, standaloneNames)
  console.error(`[prereq] Copied ${copyResult.copied.length} files, ${copyResult.failed.length} failed`)

  // Generate missing standalone files that can be auto-generated
  const pendingStandalone = matched.filter((p) => p.prereq_kind === 'standalone' && !p.ready)
  const genResult = await generateStandaloneFiles(pendingStandalone, testDataDir)
  console.error(`[prereq] Generated ${genResult.generated.length} files, skipped ${genResult.skipped.length}`)

  // Update ready status for generated files
  const finalPrereqs = matched.map((p) => {
    if (genResult.generated.includes(p.object_name)) return { ...p, ready: true }
    return p
  })

  // Build inventory
  const inventory = buildPrerequisiteInventory(finalPrereqs)

  // Write prerequisites.json
  await writeJson(join(opts.runDir, 'prerequisites.json'), { prerequisites: finalPrereqs, inventory })

  // Debug: prerequisite analysis summary
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'prerequisite_analysis:summary', {
    implicit: implicit.length,
    explicit: explicit.length,
    merged: merged.length,
    existingFiles: existingFiles.length,
    copied: copyResult.copied.length,
    generated: genResult.generated.length,
    totalReady: inventory.summary.ready,
    totalPending: inventory.summary.pending,
  }))

  const completedTask = {
    ...updateStageStatus(updatedTask, 'prerequisite_analysis', 'completed'),
    prerequisites: finalPrereqs,
  }
  const updatedRun = { ...run, prerequisite_analysis_completed_at: nowIso() }
  return { ...state, task: completedTask, run: updatedRun }
}

async function runDependencyClassification(state, opts) {
  const { task, run } = state
  if (task.stages.dependency_classification?.status === 'completed') return state

  const updatedTask = updateStageStatus(task, 'dependency_classification', 'in_progress')

  // Resume check: if needs_user_input.json exists and --platform-config now supplied, proceed
  // If needs_user_input.json exists but no config, re-emit the halt (stage stays in_progress).
  const needsInputPath = join(opts.runDir, 'needs_user_input.json')
  const needsInputExists = await fileExists(needsInputPath)
  if (needsInputExists && !opts.platformConfig) {
    // Still halted — stage remains in_progress, orchestrator will prompt user
    console.error('[dep-class] Still waiting for --platform-config. needs_user_input.json exists.')
    await saveState({ ...state, task: updatedTask })
    return { ...state, task: updatedTask }
  }
  if (needsInputExists && opts.platformConfig) {
    // User provided config after being prompted — delete the halt file and proceed
    const { unlink } = await import('node:fs/promises')
    await unlink(needsInputPath)
  }

  // Read prerequisites from prior stage
  const prereqData = await readJson(join(opts.runDir, 'prerequisites.json'), null)
  if (!prereqData) {
    throw new Error('prerequisites.json not found — run prerequisite_analysis first')
  }

  // Read QA plan for platform object detection
  const qaPlanPath = join(opts.runDir, 'context', 'qa_plan_input.md')
  let parsedPlan = { scenarios: [] }
  try {
    const qaPlanText = await readFile(qaPlanPath, 'utf8')
    parsedPlan = parseQaPlan(qaPlanText)
  } catch { /* QA plan not available */ }

  // Detect platform objects via phrase-based patterns
  const detectedObjects = detectPlatformObjectReferences(parsedPlan)
  console.error(`[dep-class] Detected ${detectedObjects.length} platform object references`)

  // Merge detected objects into prerequisites as platform entries
  let allPrereqs = [...(prereqData.prerequisites || [])]
  for (const obj of detectedObjects) {
    const exists = allPrereqs.some(p => p.object_type === obj.object_type && p.description === obj.description)
    if (!exists) {
      allPrereqs.push({
        object_type: obj.object_type,
        object_name: `detected_${obj.object_type}_${allPrereqs.length + 1}`,
        prereq_kind: 'platform',
        description: obj.description,
        ready: false,
        platform_info: null,
        needed_by: obj.needed_by,
      })
    }
  }

  // If platform config supplied, merge explicit entries — match by description for precision
  if (opts.platformConfig) {
    try {
      const explicit = await readJson(opts.platformConfig, [])
      for (const entry of explicit) {
        // Match by object_name first (most precise), then by object_type + description
        const idx = allPrereqs.findIndex(p =>
          p.prereq_kind === 'platform' && !p.ready && (
            (entry.object_name && p.object_name === entry.object_name) ||
            (p.object_type === entry.object_type && p.description === entry.description) ||
            (p.object_type === entry.object_type && !p.ready)
          ),
        )
        if (idx >= 0) {
          allPrereqs[idx] = { ...allPrereqs[idx], ...entry, ready: true }
        } else {
          allPrereqs.push({ ...entry, prereq_kind: 'platform', ready: true })
        }
      }
    } catch (err) {
      throw new Error(`Invalid platform config at ${opts.platformConfig}: ${err.message}`)
    }
  }

  // Build inventory and classify
  const inventory = buildPrerequisiteInventory(allPrereqs)
  const dependencyType = classifyDependencyType(inventory)
  console.error(`[dep-class] Classification: ${dependencyType}`)

  // If objects detected and no platform-config, halt with user input request.
  // Stage stays in_progress — orchestrator will prompt user and re-run with --platform-config.
  if (inventory.platform.length > 0 && !opts.platformConfig) {
    const envInfo = await readJson(join(opts.runDir, 'context', 'environment.json'), {})
    const prompt = buildPlatformConfigPrompt(detectedObjects, envInfo)
    await writeJson(needsInputPath, { detected_objects: detectedObjects, prompt })
    console.error('[dep-class] Platform objects detected but no --platform-config. Wrote needs_user_input.json.')

    // Write partial dependency report and prerequisites (for debugging)
    const summary = buildDependencySummary(inventory, dependencyType)
    await writeJson(join(opts.runDir, 'dependency_report.json'), {
      dependency_type: dependencyType,
      summary,
      inventory,
      detected_platform_objects: detectedObjects,
      halted: true,
    })
    await writeJson(join(opts.runDir, 'prerequisites.json'), { prerequisites: allPrereqs, inventory })

    // Debug log
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'dependency_classification:halted', {
      detectedObjects: detectedObjects.length,
      dependencyType,
      platformCount: inventory.platform.length,
    }))

    // Save state with stage still in_progress — do NOT mark completed
    await saveState({ ...state, task: updatedTask })
    return { ...state, task: updatedTask }
  }

  // Write dependency report
  const summary = buildDependencySummary(inventory, dependencyType)
  await writeJson(join(opts.runDir, 'dependency_report.json'), {
    dependency_type: dependencyType,
    summary,
    inventory,
    detected_platform_objects: detectedObjects,
  })

  // Update prerequisites.json with merged data
  await writeJson(join(opts.runDir, 'prerequisites.json'), { prerequisites: allPrereqs, inventory })

  // Auto-skip object_creation when no objects needed
  let finalTask = updatedTask
  if (dependencyType === 'none' || dependencyType === 'files_only') {
    finalTask = updateStageStatus(finalTask, 'object_creation', 'skipped')
    console.error('[dep-class] No platform objects — skipping object_creation stage')
  }

  // Debug log
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'dependency_classification:summary', {
    detectedObjects: detectedObjects.length,
    dependencyType,
    platformCount: inventory.platform.length,
    standaloneCount: inventory.standalone.length,
  }))

  const completedTask = updateStageStatus(finalTask, 'dependency_classification', 'completed')
  const updatedRun = { ...run, dependency_classification_completed_at: nowIso() }
  return { ...state, task: completedTask, run: updatedRun }
}

async function runTestPlan(state, opts) {
  const { task, run } = state
  if (task.stages.test_plan.status === 'completed') return state

  // Resume check: if stage is in_progress and test_plan.json exists, mark completed
  // (test_plan.md is deprecated — only JSON is produced)
  if (task.stages.test_plan.status === 'in_progress') {
    const jsonExists = await fileExists(join(opts.runDir, 'test_plan.json'))
    if (jsonExists) {
      const completedTask = updateStageStatus(task, 'test_plan', 'completed')
      const updatedRun = { ...run, test_plan_completed_at: nowIso() }
      return { ...state, task: completedTask, run: updatedRun }
    }

    // Output files missing after prior spawn — check retry limit
    const attempts = run.spawn_history.filter(s => s.stage === 'test_plan').length
    const missingFiles = 'test_plan.json'
    if (attempts >= MAX_SPAWN_ATTEMPTS) {
      const msg = `test_plan stage failed after ${attempts} spawn attempts. Missing: ${missingFiles}`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    // Log the retry
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `test_plan output missing after spawn attempt ${attempts}. Missing: ${missingFiles}`,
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

  // Read prerequisites inventory if available
  let prerequisiteContext = ''
  try {
    const prereqData = await readJson(join(opts.runDir, 'prerequisites.json'), null)
    if (prereqData && prereqData.inventory) {
      prerequisiteContext = buildPrerequisitePromptContext(prereqData.inventory)
    }
  } catch { /* prerequisites not available — proceed without */ }

  // Check if this is a rewrite (review_feedback.md exists from prior review loop)
  let feedback = ''
  try {
    feedback = await readFile(join(opts.runDir, 'review_feedback.md'), 'utf8')
  } catch { /* no feedback — first write */ }

  // Build prompt: rewrite prompt if feedback exists, otherwise fresh prompt
  const prompt = feedback
    ? buildRewritePrompt(parsedPlan, envInfo, feedback, wikiKnowledge, prerequisiteContext, opts.runDir)
    : buildTestPlanPrompt(parsedPlan, envInfo, BROWSER_REF, wikiKnowledge, prerequisiteContext, opts.runDir)
  const manifest = buildTestPlanManifest(opts.runDir, prompt)

  // Debug: test plan build
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'test_plan:build', {
    scenarioCount: parsedPlan.scenarios?.length || 0,
    promptLength: prompt.length,
  }))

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
        const completedTask = updateStageStatus(task, 'review', 'completed')
        const updatedRun = { ...run, review_completed_at: nowIso() }
        return { ...state, task: completedTask, run: updatedRun }
      }

      // FAIL and iterations < 3: write feedback and reset for rewrite
      console.log(`[review] FAIL (score ${reviewResult.rawScore}, iteration ${iteration + 1}/3). Resetting for rewrite.`)
      const feedback = buildRewriteFeedback(reviewResult)
      await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')

      // Debug: review loop triggered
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
      // Return with reset state — next resume will trigger runTestPlan
      return { ...state, task: resetTask, run }
    }

    // Review output missing after prior spawn — check retry limit
    const reviewAttempts = run.spawn_history.filter(s => s.stage === 'review').length
    if (reviewAttempts >= MAX_SPAWN_ATTEMPTS) {
      const msg = `review stage failed after ${reviewAttempts} spawn attempts. Missing: review_result.md`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    // Log the retry
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `review output missing after spawn attempt ${reviewAttempts}. Missing: review_result.md`,
      `Re-emitting spawn manifest (attempt ${reviewAttempts + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read test_plan.json (test_plan.md is deprecated) and format as text for review
  const testPlanJson = await readJson(join(opts.runDir, 'test_plan.json'), [])
  const testPlanScenarios = Array.isArray(testPlanJson) ? testPlanJson : (testPlanJson.scenarios || [])
  const testPlanText = JSON.stringify(testPlanScenarios, null, 2)

  const rubrics = buildRubrics()

  // Read prerequisites inventory for review context
  let prerequisiteInventory = null
  try {
    const prereqData = await readJson(join(opts.runDir, 'prerequisites.json'), null)
    if (prereqData && prereqData.inventory) {
      prerequisiteInventory = prereqData.inventory
    }
  } catch { /* prerequisites not available */ }

  const prompt = formatReviewPrompt(rubrics, testPlanText, prerequisiteInventory)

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

  // Object creation is auto-triggered by dependency classification.
  // The dependency_classification stage sets object_creation to 'skipped' when no objects needed.
  // When classification says none/files_only, Stage 6 is skipped unconditionally —
  // --create-objects flag only forces Stage 6 when classification detects objects.
  const depReport = await readJson(join(opts.runDir, 'dependency_report.json'), null)
  const depType = depReport?.dependency_type || 'none'
  if (depType === 'none' || depType === 'files_only') {
    const updatedTask = updateStageStatus(task, 'object_creation', 'skipped')
    return { ...state, task: updatedTask }
  }

  // Resume check: if stage is in_progress and all object results exist, mark completed
  if (task.stages.object_creation.status === 'in_progress') {
    const manifestData = await readJson(join(opts.runDir, 'object_manifest.json'), null)
    if (manifestData) {
      const total = manifestData.total || 0
      let allDone = total > 0
      for (let i = 1; i <= total; i += 1) {
        if (!(await fileExists(join(opts.runDir, `object_result_${i}.json`)))) {
          allDone = false
          break
        }
      }
      if (allDone) {
        const completedTask = updateStageStatus(task, 'object_creation', 'completed')
        const updatedRun = { ...run, object_creation_completed_at: nowIso() }
        // Collect raw output (compile deferred to learning stage)
        const runKey = task.run_id || opts.runDir.split('/').pop()
        try {
          const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
          const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
          const outputDir = join(repoRoot, 'output')
          const knowledgeDir = join(repoRoot, 'knowledge')
          await injectKnowledge('qa-browser-test', runKey, { outputDir, knowledgeDir, skipCompile: true })
          console.log(`[wiki:objects] Raw output collected for ${runKey} (compile deferred to learning stage)`)
        } catch { /* non-fatal */ }
        return { ...state, task: completedTask, run: updatedRun }
      }
    }
  }

  // Load test plan JSON for object inventory — normalize: JSON may be a plain array or { scenarios: [...] }
  const testPlanRaw = await readJson(join(opts.runDir, 'test_plan.json'), [])
  const testPlanScenarios = Array.isArray(testPlanRaw) ? testPlanRaw : (testPlanRaw.scenarios || [])
  const { objects, total } = buildObjectManifest(testPlanScenarios)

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
          task: `Create test object: ${obj.object_type} "${obj.object_name}"\nSteps: ${obj.creation_steps}\nSave to: ${obj.save_location}\nEnvironment: ${envInfo.url}\nUser: ${envInfo.user}${buildOutputDirInstruction(opts.runDir)}`,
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

  // Load test plan for scenarios — normalize: JSON may be a plain array or { scenarios: [...] }
  const testPlanRaw = await readJson(join(opts.runDir, 'test_plan.json'), [])
  const scenarios = Array.isArray(testPlanRaw) ? testPlanRaw : (testPlanRaw.scenarios || [])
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

    // Update scenario status from result
    updatedTask = updateScenarioStatus(updatedTask, scenario.id, result.status || 'pass', {
      steps_pass: result.steps_pass || 0,
      lessons_captured: (result.lessons || []).length,
      knowledge_required: result.knowledge_required || '',
      lessons: result.lessons || [],
      screenshots: result.screenshots || [],
      observations: result.observations || [],
    })

    // Debug: result consumption
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:result', {
      scenarioId: scenario.id,
      status: result.status || 'pass',
      lessonCount: (result.lessons || []).length,
    }))

    // Append lessons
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

    // Update progress file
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

  updatedTask = updateStageStatus(updatedTask, 'execution', 'in_progress')

  // Find next pending/error scenario (apply SCENARIO_FILTER if set)
  const { testable: allTestable } = buildExecutionPlan(scenarios)
  const testable = opts.scenarioFilter
    ? filterByIds(allTestable, opts.scenarioFilter)
    : allTestable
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

  // Read wiki knowledge if available (written during init stage)
  let wikiText = ''
  try {
    const { readFile: rf } = await import('node:fs/promises')
    const wikiPath = join(opts.runDir, 'context', 'wiki_knowledge.md')
    wikiText = await rf(wikiPath, 'utf8')
  } catch { /* wiki knowledge not available — proceed without it */ }

  // Resolve browser reference: use HTTP API if daemon connection file exists, else $B fallback.
  // The connection file is written by runInit; if the daemon dies mid-run the subagent will
  // receive an HTTP error on the first command and can fall back gracefully.
  const connectionInfo = await readConnectionFile(opts.runDir)
  const browserRef = connectionInfo ? buildBrowseApiReference(connectionInfo) : BROWSER_REF

  // Build prompt and manifest for next scenario
  const prompt = buildScenarioPrompt(nextScenario, envInfo, lessonsText, browserRef, wikiText, opts.runDir)
  const manifest = buildScenarioManifest(opts.runDir, nextScenario, prompt)

  // Debug: scenario selection
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:select', {
    scenarioId: nextScenario.id,
    batchIndex: 0,
    position: testable.indexOf(nextScenario) + 1,
  }))

  const manifestPath = join(opts.runDir, `spawn_manifest_exec_${nextScenario.id}.json`)
  await writeJson(manifestPath, manifest)

  const updatedRun = {
    ...run,
    spawn_history: [
      ...run.spawn_history,
      { stage: 'execution', scenario_id: nextScenario.id, subagent: 'qa-scenario-executor', status: 'pending' },
    ],
  }

  // Init progress file if it does not exist
  const progressPath = join(opts.runDir, 'test_progress.md')
  if (!(await fileExists(progressPath))) {
    await initProgressFile(progressPath, {
      url: envInfo.url,
      user: envInfo.user,
      date: new Date().toISOString().slice(0, 10),
    })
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

  // Debug: learning summary
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'learning:summary', {
    pass: counts.pass || 0,
    fail: counts.fail || 0,
    blocked: counts.blocked || 0,
    totalLessons: lessonEntries.length,
  }))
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
  prerequisite_analysis: runPrerequisiteAnalysis,
  dependency_classification: runDependencyClassification,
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
    // Inject knowledge into wiki after learning stage completes (non-fatal)
    if (opts.stage === 'learning' && isRunCompleted(state.task)) {
      const runKey = state.task.run_id || opts.runDir.split('/').pop()
      try {
        const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
        const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
        const outputDir = join(repoRoot, 'output')
        const knowledgeDir = join(repoRoot, 'knowledge')
        const result = await injectKnowledge('qa-browser-test', runKey, { outputDir, knowledgeDir })
        if (result.compiled) {
          console.log(`[wiki:post-run] Knowledge compiled for ${runKey}`)
        } else if (result.skippedReason) {
          console.log(`[wiki:post-run] Injection skipped: ${result.skippedReason}`)
        } else if (result.error) {
          console.log(`[wiki:post-run] Injection failed (non-fatal): ${result.error}`)
          // Fall back to advisory
          try {
            const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
            console.log(buildAdvisoryMessage('qa-browser-test', runKey))
          } catch { /* advisory module unavailable */ }
        }
      } catch (importErr) {
        // Module import failure → fall back to advisory
        try {
          const { buildAdvisoryMessage } = await import('../../../strategy-knowledge/scripts/lib/advisory.mjs')
          console.log(buildAdvisoryMessage('qa-browser-test', runKey))
        } catch { /* skip silently */ }
      }
    }
  } catch (err) {
    if (err instanceof SpawnSignal) {
      console.log(`SPAWN_MANIFEST: ${err.manifestPath}`)
      return
    }
    // Debug: error catch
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
// Node resolves symlinks in import.meta.url but not in process.argv[1].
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
