// CLI entry point: dispatches to individual stage functions.
// Usage: node scripts/lib/runStage.mjs <stage> <runDir> [--qa-plan <path>] [--scenario-timeout <min>] [--scenario-filter <ids>]
//
// Envs flow via `QA_BROWSER_ENVS_JSON` (written by envParserCli.mjs); this script does
// not accept `--env-url` or `--user` directly (removed in the multi-env refactor).
//
// Follows the runPhase.mjs pattern from qa-plan-orchestrator:
// - Loads state from runDir
// - Runs the requested stage
// - Saves state
// - Emits SPAWN_MANIFEST: <path> when a subagent is needed, then exits

import { readFile, writeFile, unlink, cp, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname, resolve, basename } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import {
  loadState, saveState, defaultTask, defaultRun,
  updateStageStatus, updateScenarioStatus, isRunCompleted,
  beginStage, finishStage, appendSpawnHistory,
} from './workflowState.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { buildTestPlanPrompt, buildTestPlanManifest, buildRewritePrompt } from './testPlanBuilder.mjs'
import { buildRubrics, parseReviewResult, buildRewriteFeedback } from './reviewRubrics.mjs'
import { buildReviewPrompt } from './reviewPromptBuilder.mjs'
import { buildDepClassifierPrompt, buildDepClassifierManifest } from './depClassifierBuilder.mjs'
import { buildStandaloneFileCreatorRequest } from './standaloneFileCreatorBuilder.mjs'
import { buildExecutionPlan, buildScenarioPrompt, buildScenarioManifest, filterByIds } from './scenarioRunner.mjs'
import { readLessonsForPropagation, appendLesson, buildLessonEntry, buildFinalLessonsFile } from './learningCapture.mjs'
import { initProgressFile, updateProgressFile } from './progressTracker.mjs'
import { readJson, writeJson, fileExists, nowIso } from '../../../../lib/json-io.mjs'
import { isDebugMode, debugInit, debugAppend, formatDebugEntry, formatProblemEntry } from './debugLog.mjs'
import { loadRegistry, mergeProfileWithOverrides, deleteProfile, saveRegistry } from './profileRegistry.mjs'
import { buildProfilesManifest } from './profilesStageBuilder.mjs'
import { buildWikiQuery, classifyGaps } from './wikiQueryBuilder.mjs'

const MODULE_DIR = dirname(fileURLToPath(import.meta.url))

// Max times a stage can emit SPAWN_MANIFEST before erroring out
const MAX_SPAWN_ATTEMPTS = 3

const WIKI_MIN_SCORE = 4

// Parse CLI args
function parseArgs(argv) {
  const [stage, runDir, ...rest] = argv
  const opts = { stage, runDir }

  // write-meta has a positional <scenarioId> before flags
  let startIdx = 0
  if (stage === 'write-meta' && rest.length > 0 && !rest[0].startsWith('--')) {
    opts.scenarioId = rest[0]
    startIdx = 1
  }

  for (let i = startIdx; i < rest.length; i += 1) {
    if (rest[i] === '--qa-plan') { opts.qaPlan = rest[++i] }
    else if (rest[i] === '--env-url' || rest[i] === '--user' || rest[i] === '--credentials') {
      console.error(`runStage.mjs: ${rest[i]} was removed in the multi-env refactor. Callers must pass env config via QA_BROWSER_ENVS_JSON (set by run.sh via envParserCli.mjs).`)
      process.exit(2)
    }
    else if (rest[i] === '--scenario-timeout') { opts.scenarioTimeout = Number(rest[++i]) || 10 }
    else if (rest[i] === '--scenario-filter') { opts.scenarioFilter = rest[++i] }
    // write-meta flags (Block 1 / 3 post-dispatch contract)
    else if (rest[i] === '--wiki-articles') { opts.wikiArticles = Number(rest[++i]) || 0 }
    else if (rest[i] === '--lessons-in') { opts.lessonsIn = Number(rest[++i]) || 0 }
    else if (rest[i] === '--lessons-out') { opts.lessonsOut = Number(rest[++i]) || 0 }
    else if (rest[i] === '--agent-name') { opts.agentName = rest[++i] }
    else if (rest[i] === '--agent-runtime') { opts.agentRuntime = rest[++i] }
    else if (rest[i] === '--fallback-used') { opts.fallbackUsed = rest[++i] === 'true' }
    else if (rest[i] === '--started-at') { opts.startedAt = rest[++i] }
    else if (rest[i] === '--completed-at') { opts.completedAt = rest[++i] }
    else if (rest[i] === '--profiles-list') { opts.profilesListMode = true }
    else if (rest[i] === '--profiles-delete') { opts.profilesDeleteMode = rest[++i] }
    else if (rest[i] === '--profile-registry') { opts.profileRegistry = rest[++i] }
    else if (rest[i] === '--profile') { opts.profileCliDefault = rest[++i] }
  }
  // Also read from env vars (set by run.sh)
  if (!opts.scenarioFilter && process.env.SCENARIO_FILTER) { opts.scenarioFilter = process.env.SCENARIO_FILTER }
  return opts
}

// Signal that a spawn manifest is ready (orchestrator will handle dispatch)
function spawnSignal(manifestPath) {
  return Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath })
}

// True when caller asked us to retry stages that were previously skipped.
// Set by run.sh --reconcile-progress (RECONCILE_PROGRESS=1) or by an explicit
// QA_BROWSER_RETRY_SKIPPED=1 escape hatch.
function shouldRetrySkipped() {
  return process.env.RECONCILE_PROGRESS === '1' || process.env.QA_BROWSER_RETRY_SKIPPED === '1'
}

// Pure: return a new task with any 'skipped' stages converted back to 'pending',
// clearing their skipped_reason. Idempotent — if no stage is skipped the input
// task is returned unchanged. Used by --reconcile-progress for after-the-fact replays.
function liftSkippedToPending(task) {
  const updated = { ...task.stages }
  let changed = false
  for (const [k, v] of Object.entries(updated)) {
    if (v?.status === 'skipped') {
      updated[k] = { ...v, status: 'pending', skipped_reason: undefined }
      changed = true
    }
  }
  return changed ? { ...task, stages: updated, status: 'in_progress' } : task
}

// --- Stage implementations ---

async function runInit(state, opts) {
  const { task, run } = state
  if (task.stages.init.status === 'completed') return state

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'init')

  await debugInit(opts.runDir, task.run_id || 'unknown')

  const contextDir = join(opts.runDir, 'context')
  await mkdir(contextDir, { recursive: true })
  if (opts.qaPlan) {
    await cp(opts.qaPlan, join(contextDir, 'qa_plan_input.md'))
  }

  const envData = {
    envs: task.envs || {},
    project: task.run_id,
    headless: task.flags?.headless ?? true,
  }
  await writeJson(join(contextDir, 'environment.json'), envData)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'init:env', envData))

  await mkdir(join(opts.runDir, 'screenshots'), { recursive: true })
  await mkdir(join(opts.runDir, 'test-data'), { recursive: true })

  // Begin the strategy-test run that owns knowledge for this qa-browser-test run.
  // Fails hard on error — no subagent prompt is buildable without strategy_test_run_dir.
  const repoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
    ? resolve(process.env.QA_STRATEGY_TEST_REPO_ROOT)
    : resolve(MODULE_DIR, '../../../..')
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')
  const args = ['begin', task.run_id, '--repo-root', repoRoot, '--json']
  if (process.env.QA_STRATEGY_TEST_RUNS_ROOT) {
    args.push('--runs-root', resolve(process.env.QA_STRATEGY_TEST_RUNS_ROOT))
  }
  const result = spawnSync(process.execPath, [stCli, ...args], { encoding: 'utf8' })
  if (result.status !== 0) {
    const errOut = (result.stderr || result.stdout || '').toString()
    throw new Error(`strategy-test-run begin failed: ${errOut}\n  retry: ${stCli} ${args.join(' ')}`)
  }
  let payload
  try { payload = JSON.parse(result.stdout) } catch {
    throw new Error(`strategy-test-run begin returned non-JSON output: ${result.stdout}`)
  }
  if (!payload?.ok || typeof payload.run_dir !== 'string') {
    throw new Error(`strategy-test-run begin payload missing ok/run_dir: ${result.stdout}`)
  }

  const runWithPath = { ...updatedRun, strategy_test_run_dir: payload.run_dir }

  const { task: completedTask, run: completedRun } = finishStage(updatedTask, runWithPath, 'init')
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

  // Refined query: scenario titles + knowledge_required only (categories dropped).
  let queryTerms = []
  let gapSeeds = []
  try {
    const qaPlanText = await readFile(join(contextDir, 'qa_plan_input.md'), 'utf8')
    const parsedPlan = parseQaPlan(qaPlanText)
    const built = buildWikiQuery({
      parsedPlan,
      knowledgeRequired: Array.isArray(task.knowledge_required) ? task.knowledge_required : [],
    })
    queryTerms = built.queryTerms
    gapSeeds = built.gapSeeds
  } catch { /* plan not readable — empty query returns all eligible articles */ }

  // Wiki knowledge retrieval (non-fatal, operational knowledge only)
  let retrievedArticles = []
  let rejectedArticles = []
  try {
    const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
    const wikiKnowledge = await loadRelevantKnowledge({
      queryTexts: queryTerms,
      limit: 5,
      type: 'operational',
      minScore: WIKI_MIN_SCORE,
    })
    retrievedArticles = wikiKnowledge.articles || []
    rejectedArticles = wikiKnowledge.rejectedArticles || []
    if (retrievedArticles.length > 0) {
      const wikiArtifact = _formatWikiKnowledgeArtifact(task.run_id, wikiKnowledge)
      await writeFile(join(contextDir, 'wiki_knowledge.md'), wikiArtifact, 'utf8')
      console.log(`[wiki] Loaded ${retrievedArticles.length} operational articles`)
      for (const article of retrievedArticles) {
        console.log(`  - ${article.slug} (${article.title})`)
      }
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'knowledge_retrieval:wiki', {
        articlesFound: retrievedArticles.length,
        rejectedCount: rejectedArticles.length,
        query: queryTerms.join(' '),
        status: wikiKnowledge.status || 'ok',
      }))
    } else {
      console.log(`[wiki] No relevant operational knowledge found (${rejectedArticles.length} rejected below minScore)`)
      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'knowledge_retrieval:wiki', {
        articlesFound: 0,
        rejectedCount: rejectedArticles.length,
        query: queryTerms.join(' '),
        status: 'empty',
      }))
    }
  } catch (err) {
    console.log(`[wiki] Retrieval skipped: ${err.message}`)
  }

  // Persist knowledge_gaps.json (always — even when retrieval is empty).
  try {
    const { covered, uncovered } = classifyGaps({ gapSeeds, articles: retrievedArticles })
    const gapsDoc = {
      query_terms: queryTerms,
      gap_seeds: gapSeeds,
      covered_seeds: covered,
      uncovered_seeds: uncovered,
      articles_found: retrievedArticles.map(a => ({ slug: a.slug, title: a.title, score: a.score ?? null, matched_terms: a.matchedTerms ?? [] })),
      rejected_articles: rejectedArticles.map(a => ({
        slug: a.slug,
        title: a.title,
        score: a.score ?? null,
        matched_terms: a.matchedTerms ?? [],
      })),
    }
    await writeFile(join(contextDir, 'knowledge_gaps.json'), JSON.stringify(gapsDoc, null, 2), 'utf8')
  } catch (err) {
    console.log(`[wiki] Could not write knowledge_gaps.json: ${err.message}`)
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

  // Read the envs structure written in Stage 1 so the classifier knows which roles are configured
  const envInfoForDep = await readJson(join(opts.runDir, 'context', 'environment.json'), {})

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runDependencyClassification: run.strategy_test_run_dir is missing — Stage 1 must complete first')

  // Build and write spawn manifest
  const prompt = buildDepClassifierPrompt(qaPlanText, task.run_id, opts.runDir, { strategyTestRunDir }, envInfoForDep)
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
  throw spawnSignal(manifestPath)
}

export async function runProfileCollection(state, opts) {
  const { task, run } = state
  if (task.stages.profile_collection?.status === 'completed') return state

  // Resume check: if in_progress and profiles_snapshot.json exists → complete
  if (task.stages.profile_collection?.status === 'in_progress') {
    const snapshotExists = await fileExists(join(opts.runDir, 'profiles_snapshot.json'))
    if (snapshotExists) {
      const { task: completedTask, run: completedRun } = finishStage(task, run, 'profile_collection')
      return { ...state, task: completedTask, run: completedRun }
    }
  }

  const objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), { strategy_objects: [], standalone_files: [] })
  const registry = await loadRegistry(opts.registryPath)

  const manifest = buildProfilesManifest({
    runId: task.run_id,
    runDir: opts.runDir,
    registryPath: opts.registryPath,
    objectsToCreate,
    registry,
    runtimeProfiles: opts.runtimeProfiles || {},
    flagOverrides: opts.flagOverrides || {},
    cliDefault: opts.cliDefault || null,
    supportingOverrides: opts.supportingOverrides || {},
  })

  const needsPrompt = manifest.profiles.some((p) => p.missing.length > 0 || p.conflicts.length > 0)

  if (manifest.profiles.length === 0) {
    const { task: t, run: r } = finishStage(task, run, 'profile_collection', {
      status: 'skipped',
      skipped_reason: 'no strategy objects require profiles',
    })
    await saveState({ ...state, task: t, run: r })
    return { ...state, task: t, run: r }
  }

  if (needsPrompt && task.flags?.skip_confirm) {
    const missingByProfile = manifest.profiles
      .filter((p) => p.missing.length > 0 || p.conflicts.length > 0)
      .map((p) => `${p.name}: missing [${p.missing.join(', ')}]${p.conflicts.length ? `, conflicts on [${p.conflicts.map((c) => c.field).join(', ')}]` : ''}`)
      .join('; ')
    throw new Error(
      `profile_collection: cannot prompt under --skip-confirm. Missing fields — ${missingByProfile}. Populate the registry or pass --profile-* flags.`,
    )
  }
  if (!needsPrompt && manifest.profiles.length > 0) {
    // Auto-complete: write snapshot directly and advance
    const runDefault = opts.cliDefault
      || registry.default_profile
      || (manifest.profiles[0]?.name ?? null)
    const snapshot = {
      version: 1,
      default_profile: runDefault,
      profiles: Object.fromEntries(manifest.profiles.map((p) => [p.name, p.known])),
    }
    await writeJson(join(opts.runDir, 'profiles_snapshot.json'), snapshot)
    const { task: completedTask, run: completedRun } = finishStage(task, run, 'profile_collection')
    await saveState({ ...state, task: completedTask, run: completedRun })
    return { ...state, task: completedTask, run: completedRun }
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_profiles.json')
  await writeJson(manifestPath, manifest)
  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'profile_collection')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'profile_collection',
    subagent: 'orchestrator',
    manifest: manifestPath,
    status: 'pending',
  })
  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw spawnSignal(manifestPath)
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

  // Read objects_to_create.json for prerequisite context
  const objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), null)

  // Check if this is a rewrite (review_feedback.md exists from prior review loop)
  let feedback = ''
  try {
    feedback = await readFile(join(opts.runDir, 'review_feedback.md'), 'utf8')
  } catch { /* no feedback — first write */ }

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runTestPlan: run.strategy_test_run_dir is missing — Stage 1 must complete first')

  // Build prompt: rewrite prompt if feedback exists, otherwise fresh prompt
  const prompt = feedback
    ? buildRewritePrompt(parsedPlan, envInfo, feedback, { strategyTestRunDir }, objectsToCreate, opts.runDir)
    : buildTestPlanPrompt(parsedPlan, envInfo, { strategyTestRunDir }, objectsToCreate, opts.runDir)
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
  throw spawnSignal(manifestPath)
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

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runReview: run.strategy_test_run_dir is missing — Stage 1 must complete first')

  const rubrics = buildRubrics()
  const prompt = buildReviewPrompt({ testPlanText: testPlanMd, rubrics, objectsToCreate, strategyTestRunDir })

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
  throw spawnSignal(manifestPath)
}

async function runUserPlanApproval(state, opts) {
  const { task, run } = state
  if (task.stages.user_plan_approval.status === 'completed') return state

  const skipConfirm = task.flags?.skip_confirm || process.env.QA_BROWSER_SKIP_CONFIRM === 'true'
  if (skipConfirm) {
    const { task: t1, run: r1 } = beginStage(task, run, 'user_plan_approval')
    const { task: t2, run: r2 } = finishStage(t1, r1, 'user_plan_approval')
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'user_plan_approval:skipped', { reason: 'skip_confirm' }))
    return { ...state, task: t2, run: r2 }
  }

  const approvalPath = join(opts.runDir, 'user_approval_result.json')

  if (task.stages.user_plan_approval.status === 'in_progress') {
    const result = await readJson(approvalPath, null)

    if (result) {
      // Consume result file before acting on it
      await unlink(approvalPath).catch(() => {})

      if (result.approved) {
        const { task: completedTask, run: completedRun } = finishStage(task, run, 'user_plan_approval')
        await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'user_plan_approval:approved', {
          iteration: task.user_plan_approval_iteration ?? 0,
        }))
        return { ...state, task: completedTask, run: completedRun }
      }

      // User provided feedback — write it and reset stages for re-plan
      const iteration = (task.user_plan_approval_iteration ?? 0) + 1
      const feedback = result.feedback || ''
      await writeFile(join(opts.runDir, `user_feedback_iteration_${iteration}.md`), feedback, 'utf8')
      // review_feedback.md is read by buildRewritePrompt in runTestPlan
      await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')

      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'user_plan_approval:feedback', {
        iteration,
        feedbackLength: feedback.length,
      }))

      let resetTask = updateStageStatus(task, 'test_plan', 'pending')
      resetTask = updateStageStatus(resetTask, 'review', 'pending')
      resetTask = { ...resetTask, user_plan_approval_iteration: iteration }
      const runWithHistory = appendSpawnHistory(run, {
        stage: 'user_plan_approval',
        status: 'feedback_received',
        iteration,
      })

      // Write manifest signalling orchestrator to resume (test_plan will re-dispatch on next resume)
      const manifest = {
        type: 'user_plan_revision',
        test_plan_path: join(opts.runDir, 'test_progress.md'),
        iteration,
      }
      const manifestPath = join(opts.runDir, 'spawn_manifest_user_approval.json')
      await writeJson(manifestPath, manifest)
      await saveState({ ...state, task: resetTask, run: runWithHistory })
      throw spawnSignal(manifestPath)
    }

    // No result yet — re-emit signal
    const manifestPath = join(opts.runDir, 'spawn_manifest_user_approval.json')
    const manifest = {
      type: 'user_plan_approval',
      test_plan_path: join(opts.runDir, 'test_progress.md'),
      iteration: task.user_plan_approval_iteration ?? 0,
    }
    await writeJson(manifestPath, manifest)
    throw spawnSignal(manifestPath)
  }

  // First entry: begin stage and emit approval signal
  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'user_plan_approval')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'user_plan_approval',
    status: 'pending',
    iteration: 0,
  })

  const manifest = {
    type: 'user_plan_approval',
    test_plan_path: join(opts.runDir, 'test_progress.md'),
    iteration: 0,
  }
  const manifestPath = join(opts.runDir, 'spawn_manifest_user_approval.json')
  await writeJson(manifestPath, manifest)
  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw spawnSignal(manifestPath)
}

export async function runObjectCreation(state, opts) {
  const { task, run } = state
  if (task.stages.object_creation.status === 'completed' || task.stages.object_creation.status === 'skipped') {
    return state
  }

  // Read objects_to_create.json — if it doesn't exist or is empty, skip
  let objectsToCreate = await readJson(join(opts.runDir, 'objects_to_create.json'), null)
  if (!objectsToCreate) {
    const { task: updatedTask, run: updatedRun } = finishStage(task, run, 'object_creation', {
      status: 'skipped',
      skipped_reason: 'objects_to_create.json not found',
    })
    return { ...state, task: updatedTask, run: updatedRun }
  }

  // Stage 3.5 snapshot merge — pre-fill env_info from profile+overrides.
  // Safe no-op if snapshot absent (legacy run or no profiles needed).
  const snapshotPath = join(opts.runDir, 'profiles_snapshot.json')
  if (await fileExists(snapshotPath)) {
    const snapshot = await readJson(snapshotPath, { profiles: {}, default_profile: null })
    const runDefault = snapshot.default_profile
    const strategyObjs = objectsToCreate.strategy_objects || []
    const mergedObjs = strategyObjs.map((obj) => {
      const profileName = obj.creation_profile || runDefault || 'default'
      const profile = snapshot.profiles[profileName]
      if (!profile) return obj
      const envInfo = mergeProfileWithOverrides(profile, obj.creation_profile_overrides)
      return { ...obj, env_info: envInfo }
    })
    if (mergedObjs.length > 0) {
      objectsToCreate = { ...objectsToCreate, strategy_objects: mergedObjs }
      await writeJson(join(opts.runDir, 'objects_to_create.json'), objectsToCreate)
    }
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
  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runObjectCreation: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const requests = standaloneFiles.map((f, i) => buildStandaloneFileCreatorRequest(f, opts.runDir, i, { strategyTestRunDir }))

  const { buildPreamble } = await import('./strategyTestPreamble.mjs')
  const orchestratorPreamble = buildPreamble({ runDir: strategyTestRunDir })

  const manifest = {
    orchestrator_preamble: orchestratorPreamble,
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
  throw spawnSignal(manifestPath)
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

    // Post-dispatch verification: check scenario_meta for silent-fallback usage.
    // The orchestrator writes scenario_meta_<id>.json before calling --resume.
    // If absent (pre-change run), skip gracefully — no false positive.
    const allowFallback = process.env.ALLOW_FALLBACK === '1'
    const metaVerifyResult = await verifyScenarioMeta(opts.runDir, scenario.id, { allowFallback })
    const resolvedStatus = metaVerifyResult?.degraded ? 'degraded' : (result.status || 'pass')

    if (metaVerifyResult?.degraded) {
      console.error(
        `SCENARIO_DEGRADED\n  scenario_id: ${scenario.id}\n  reason: ${metaVerifyResult.reason}` +
        `\n  expected_agent: ${metaVerifyResult.expected_agent}` +
        `\n  actual_runtime: ${metaVerifyResult.actual_runtime}` +
        `\nRecovery: Check .claude/agents/qa-scenario-executor.agent.md model field.` +
        `\nSet ALLOW_FALLBACK=1 to run with the fallback anyway.`
      )
    }

    updatedTask = updateScenarioStatus(updatedTask, scenario.id, resolvedStatus, {
      steps_pass: result.steps_pass || 0,
      lessons_captured: (result.lessons || []).length,
      knowledge_required: result.knowledge_required || '',
      lessons: result.lessons || [],
      screenshots: result.screenshots || [],
      observations: result.observations || [],
    })

    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'execution:result', {
      scenarioId: scenario.id,
      status: resolvedStatus,
      lessonCount: (result.lessons || []).length,
      fallback_used: metaVerifyResult?.fallback_used ?? false,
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

    // Step-level checkboxes: tick from scenario_result.{steps_total, steps_pass}.
    if (await fileExists(progressPath)) {
      const { updateScenarioStepBoxesInFile, updateStatusSummaryInFile } = await import('./progressMdWriter.mjs')
      await updateScenarioStepBoxesInFile(progressPath, scenario.id, {
        status: result.status || 'pass',
        stepsTotal: result.steps_total ?? scenario.steps_total ?? 0,
        stepsPass: result.steps_pass ?? 0,
      })

      // Recompute Status Summary from the live scenarios array (post-update).
      const counts = updatedTask.scenarios.reduce((acc, s) => {
        const k = ['pass', 'fail', 'blocked'].includes(s.status) ? s.status
                : s.status === 'pending' ? 'pending'
                : 'pending'
        acc[k] = (acc[k] || 0) + 1
        return acc
      }, { pass: 0, fail: 0, blocked: 0, pending: 0 })
      await updateStatusSummaryInFile(progressPath, {
        total: updatedTask.scenarios.length,
        completed: counts.pass,
        failed: counts.fail,
        blocked: counts.blocked,
        pending: counts.pending,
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
    if (!taskScenario || (taskScenario.status !== 'pending' && taskScenario.status !== 'error')) return false
    const execAttempts = (stagedRun.spawn_history || []).filter(
      (e) => e.stage === 'execution' && e.scenario_id === s.id
    ).length
    return execAttempts < MAX_SPAWN_ATTEMPTS
  })

  if (!nextScenario) {
    const { task: completedTask, run: completedRun } = finishStage(stagedTask, stagedRun, 'execution')
    return { ...state, task: completedTask, run: completedRun }
  }

  const lessonsText = await readLessonsForPropagation(join(opts.runDir, 'lessons_learned.md'))

  // Per-scenario wiki refresh (Block 2): re-retrieve wiki right before dispatch.
  // Writes context/wiki_knowledge_<scenarioId>.md as the scenario-local snapshot.
  // Falls back to the Stage-2 snapshot if retrieval fails.
  let wikiText = ''
  let wikiKnowledgePath = ''
  try {
    const scenarioWikiPath = join(opts.runDir, 'context', `wiki_knowledge_${nextScenario.id}.md`)
    let refreshed = false
    try {
      const { loadRelevantKnowledge } = await import('../../../../lib/wiki-retrieval.mjs')
      const qaPlanText = await readFile(join(opts.runDir, 'context', 'qa_plan_input.md'), 'utf8').catch(() => '')
      const parsedForWiki = parseQaPlan(qaPlanText)
      const { queryTerms: scenarioQueryTerms } = buildWikiQuery({
        parsedPlan: parsedForWiki,
        knowledgeRequired: Array.isArray(stagedTask.knowledge_required) ? stagedTask.knowledge_required : [],
      })
      const freshWiki = await loadRelevantKnowledge({ queryTexts: scenarioQueryTerms, limit: 5, type: 'operational', minScore: WIKI_MIN_SCORE })
      if (freshWiki.articles.length > 0) {
        const wikiArtifact = _formatWikiKnowledgeArtifact(stagedTask.run_id, freshWiki)
        await writeFile(scenarioWikiPath, wikiArtifact, 'utf8')
        wikiText = wikiArtifact
        wikiKnowledgePath = scenarioWikiPath
        refreshed = true
      }
    } catch { /* wiki refresh failed — fall back to Stage-2 snapshot */ }

    if (!refreshed) {
      try {
        wikiText = await readFile(join(opts.runDir, 'context', 'wiki_knowledge.md'), 'utf8')
        // Copy Stage-2 snapshot as the per-scenario file so wiki_knowledge_path is always present
        await writeFile(scenarioWikiPath, wikiText, 'utf8')
        wikiKnowledgePath = scenarioWikiPath
      } catch { /* wiki knowledge not available */ }
    }
  } catch { /* outer guard: wiki is non-fatal */ }

  const prompt = buildScenarioPrompt(nextScenario, envInfo, lessonsText, envInfo.headless, wikiText, opts.runDir, wikiKnowledgePath)
  const manifest = buildScenarioManifest(opts.runDir, nextScenario, prompt, { wikiKnowledgePath })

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
  throw spawnSignal(manifestPath)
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
    {
      url: envInfo.envs?.library?.urls?.default
        ?? Object.values(envInfo.envs?.library?.urls || {})[0]
        ?? '',
      application: envInfo.project,
      feature: task.run_id,
    },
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
  const stage = task.stages.knowledge_injection
  if (stage?.status === 'completed') return state

  const repoRoot = resolve(MODULE_DIR, '../../../..')
  const outputDir = process.env.QA_BROWSER_TEST_OUTPUT_DIR
    ? resolve(process.env.QA_BROWSER_TEST_OUTPUT_DIR)
    : join(repoRoot, 'output')
  const knowledgeDir = process.env.KNOWLEDGE_DIR
    ? resolve(process.env.KNOWLEDGE_DIR)
    : join(repoRoot, 'knowledge')
  const runKey = task.run_id || basename(opts.runDir)
  const llmOutputFile = join(knowledgeDir, 'raw', 'qa-browser-test', runKey, 'llm_compile_output.md')

  // Resume: if stage in_progress AND llm_compile_output.md exists, finalize.
  if (stage?.status === 'in_progress' && existsSync(llmOutputFile)) {
    try {
      const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
      const result = await injectKnowledge('qa-browser-test', runKey, opts.runDir, {
        outputDir, knowledgeDir, llmOutputFile,
      })
      if (result.compiled) {
        console.log(`[wiki:inject] Article written: ${result.articlePath}`)
        // Trigger reindex synchronously (best-effort, non-fatal).
        const { spawnSync } = await import('node:child_process')
        spawnSync('bash', ['skills/strategy-knowledge/scripts/run.sh', 'reindex'], {
          cwd: repoRoot,
          encoding: 'utf8',
          timeout: 30000,
          env: { ...process.env, KNOWLEDGE_DIR: knowledgeDir },
        })
        const { task: completedTask, run: completedRun } = finishStage(task, run, 'knowledge_injection')
        return { ...state, task: completedTask, run: completedRun }
      }
      const reason = result.error || result.reason || 'unknown'
      console.log(`[wiki:inject] Skipped: ${reason}`)
      const { task: skippedTask, run: skippedRun } = finishStage(task, run, 'knowledge_injection', {
        status: 'skipped', skipped_reason: reason,
      })
      return { ...state, task: skippedTask, run: skippedRun }
    } catch (err) {
      console.log(`[wiki:inject] Resume failed: ${err.message}`)
      const { task: skippedTask, run: skippedRun } = finishStage(task, run, 'knowledge_injection', {
        status: 'skipped', skipped_reason: err.message,
      })
      return { ...state, task: skippedTask, run: skippedRun }
    }
  }

  // Emit: build manifest and pause.
  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'knowledge_injection')
  try {
    const { injectKnowledge } = await import('../../../strategy-knowledge/scripts/lib/knowledgeInjector.mjs')
    const result = await injectKnowledge('qa-browser-test', runKey, opts.runDir, {
      outputDir, knowledgeDir, bridge: 'orchestrator',
    })
    if (result.pending && result.manifestPath) {
      const runWithHistory = appendSpawnHistory(updatedRun, {
        stage: 'knowledge_injection',
        subagent: 'qa-wiki-compiler',
        manifest: result.manifestPath,
        status: 'pending',
        attempt: (run.spawn_history || []).filter(s => s.stage === 'knowledge_injection').length + 1,
      })
      await saveState({ ...state, task: updatedTask, run: runWithHistory })
      throw spawnSignal(result.manifestPath)
    }
    if (result.compiled) {
      console.log(`[wiki:inject] Compiled inline: ${result.articlePath}`)
      const { task: completedTask, run: completedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection')
      return { ...state, task: completedTask, run: completedRun }
    }
    const reason = result.reason || result.error || 'no-files-collected'
    console.log(`[wiki:inject] Skipped (${reason})`)
    const { task: skippedTask, run: skippedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection', {
      status: 'skipped', skipped_reason: reason,
    })
    return { ...state, task: skippedTask, run: skippedRun }
  } catch (err) {
    if (err?.type === 'SpawnSignal') throw err
    console.log(`[wiki:inject] Failed: ${err.message}`)
    const { task: skippedTask, run: skippedRun } = finishStage(updatedTask, updatedRun, 'knowledge_injection', {
      status: 'skipped', skipped_reason: err.message,
    })
    return { ...state, task: skippedTask, run: skippedRun }
  }
}

async function runFinalReport(state, opts) {
  const { task, run } = state
  const stage = task.stages.final_report
  if (stage?.status === 'completed') return state

  const reportPath = join(opts.runDir, 'final_report.md')

  // Resume: subagent already wrote final_report.md
  if (stage?.status === 'in_progress' && existsSync(reportPath)) {
    const { task: completedTask, run: completedRun } = finishStage(task, run, 'final_report')
    return { ...state, task: completedTask, run: completedRun }
  }

  // Retry guard
  if (stage?.status === 'in_progress') {
    const attempts = (run.spawn_history || []).filter(s => s.stage === 'final_report').length
    if (attempts >= MAX_SPAWN_ATTEMPTS) {
      throw new Error(`final_report stage failed after ${attempts} spawn attempts. Missing: final_report.md`)
    }
  }

  // Build prompt + manifest
  const { buildFinalReportPrompt, buildFinalReportManifest } = await import('./finalReportBuilder.mjs')
  const scenarioResults = []
  const { readdir } = await import('node:fs/promises')
  const entries = await readdir(opts.runDir).catch(() => [])
  for (const f of entries.sort()) {
    if (!/^scenario_result_scenario-\d+\.json$/.test(f)) continue
    const r = await readJson(join(opts.runDir, f), null)
    if (r) scenarioResults.push(r)
  }
  const counts = scenarioResults.reduce((acc, r) => {
    const k = ['pass', 'fail', 'blocked'].includes(r.status) ? r.status : 'pass'
    acc[k] = (acc[k] || 0) + 1
    return acc
  }, { pass: 0, fail: 0, blocked: 0 })

  const prompt = buildFinalReportPrompt({
    runId: task.run_id,
    runDir: opts.runDir,
    summary: { total: scenarioResults.length, ...counts },
    scenarioResults,
    lessonsLearnedPath: join(opts.runDir, 'lessons_learned.md'),
    outputFile: reportPath,
  })
  const manifest = buildFinalReportManifest(opts.runDir, prompt)
  const manifestPath = join(opts.runDir, 'spawn_manifest_final_report.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'final_report')
  const runWithHistory = appendSpawnHistory(updatedRun, {
    stage: 'final_report',
    subagent: 'qa-run-summarizer',
    manifest: manifestPath,
    status: 'pending',
    attempt: (run.spawn_history || []).filter(s => s.stage === 'final_report').length + 1,
  })
  await saveState({ ...state, task: updatedTask, run: runWithHistory })
  throw spawnSignal(manifestPath)
}

async function runSuggestionGeneration(state, opts) {
  const { runId } = state.run
  await (await import('./suggestionAgent.mjs')).runSuggestionGeneration({ runId, runDir: opts.runDir })
  return state
}

async function runGithubIssues(state, opts) {
  const { runId } = state.run
  await (await import('./githubIssuesStage.mjs')).runGithubIssuesStage({
    runId,
    runDir: opts.runDir,
  })
  return state
}

// --- Main dispatch ---

const STAGE_HANDLERS = {
  init: runInit,
  knowledge_retrieval: runKnowledgeRetrieval,
  dependency_classification: runDependencyClassification,
  profile_collection: runProfileCollection,
  test_plan: runTestPlan,
  review: runReview,
  user_plan_approval: runUserPlanApproval,
  object_creation: runObjectCreation,
  execution: runExecution,
  learning: runLearning,
  knowledge_injection: runKnowledgeInjection,
  final_report: runFinalReport,
  suggestion_generation: runSuggestionGeneration,
  github_issues: runGithubIssues,
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (opts.profilesListMode) {
    const reg = await loadRegistry(opts.profileRegistry || opts.profiles?.registryPath || join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json'))
    process.stdout.write(JSON.stringify(reg, null, 2) + '\n')
    return
  }
  if (opts.profilesDeleteMode) {
    const path = opts.profileRegistry || opts.profiles?.registryPath || join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')
    const reg = await loadRegistry(path)
    const next = deleteProfile(reg, opts.profilesDeleteMode)
    await saveRegistry(path, next)
    process.stdout.write(`Deleted profile: ${opts.profilesDeleteMode}\n`)
    return
  }

  if (!opts.stage || !opts.runDir) {
    console.error('Usage: runStage.mjs <stage|write-meta> <runDir> [options]')
    process.exit(1)
  }

  // write-meta subcommand: orchestrator calls this post-dispatch to record scenario metadata.
  // Usage: node runStage.mjs write-meta <runDir> <scenarioId> [--wiki-articles N] [--fallback-used true] ...
  if (opts.stage === 'write-meta') {
    if (!opts.runDir || !opts.scenarioId) {
      console.error('Usage: runStage.mjs write-meta <runDir> <scenarioId> [--wiki-articles N ...]')
      process.exit(1)
    }
    await writeScenarioMeta(opts.runDir, opts.scenarioId, {
      wiki_articles: opts.wikiArticles,
      lessons_in: opts.lessonsIn,
      lessons_out: opts.lessonsOut,
      agent_name: opts.agentName,
      agent_runtime: opts.agentRuntime,
      fallback_used: opts.fallbackUsed ?? false,
      started_at: opts.startedAt,
      completed_at: opts.completedAt,
    })
    console.log(`[meta] Written scenario_meta_${opts.scenarioId}.json`)
    return
  }

  const handler = STAGE_HANDLERS[opts.stage]
  if (!handler) {
    console.error(`Unknown stage: ${opts.stage}`)
    process.exit(1)
  }

  // envs come in from run.sh via QA_BROWSER_ENVS_JSON. If the var is absent or
  // malformed we pass envs=null; workflowState.loadState will preserve any envs that
  // were already persisted on disk (resume case).
  let envsFromEnv = null
  if (process.env.QA_BROWSER_ENVS_JSON) {
    try {
      envsFromEnv = JSON.parse(process.env.QA_BROWSER_ENVS_JSON)
    } catch (err) {
      console.warn(`[envs] Failed to parse QA_BROWSER_ENVS_JSON: ${err.message}`)
    }
  }

  let state = await loadState(opts.runDir, {
    runId: process.env.RUN_ID || 'unknown',
    qaPlanPath: opts.qaPlan || process.env.QA_PLAN || '',
    envs: envsFromEnv,
    flags: {
      headless: process.env.QA_BROWSER_HEADLESS !== 'false',
      skip_confirm: process.env.QA_BROWSER_SKIP_CONFIRM === 'true',
    },
  })

  // --reconcile-progress / QA_BROWSER_RETRY_SKIPPED: lift any stage previously
  // marked 'skipped' back to 'pending' so it re-runs under the current orchestrator
  // policy. No-op when neither env var is set.
  if (shouldRetrySkipped()) {
    state = { ...state, task: liftSkippedToPending(state.task) }
  }

  // Check if already completed
  if (isRunCompleted(state.task)) {
    console.log(`Run ${state.task.run_id} is already completed.`)
    return
  }

  // Thread profile opts from envParserCli through to stage handlers
  const profileOpts = opts.profiles || {}
  const defaultRegistryPath = join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')
  const stageOpts = {
    ...opts,
    registryPath: profileOpts.registryPath || opts.profileRegistry || defaultRegistryPath,
    cliDefault: profileOpts.cliDefault || opts.profileCliDefault || null,
    flagOverrides: profileOpts.overrides || {},
    supportingOverrides: profileOpts.supporting || {},
    // runtimeProfiles intentionally mirrors flagOverrides: CLI flag-overrides are the
    // only runtime source available here, so they serve double duty — filling in missing
    // fields (via flagOverrides in mergeLayered) and driving conflict detection against
    // the registry (via runtimeProfiles in detectConflicts).
    runtimeProfiles: profileOpts.overrides || {},
  }

  try {
    state = await handler(state, stageOpts)
    await saveState(state)
  } catch (err) {
    if (err?.type === 'SpawnSignal') {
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
  // Handle 'run-stage profile_collection' subcommand for subprocess testing
  if (process.argv[2] === 'run-stage' && process.argv[3] === 'profile_collection') {
    const argv = process.argv.slice(4)
    const runDirIdx = argv.indexOf('--run-dir')
    const registryIdx = argv.indexOf('--registry')
    const runDir = runDirIdx !== -1 ? argv[runDirIdx + 1] : null
    const registryPath = registryIdx !== -1 ? argv[registryIdx + 1] : null
    if (!runDir) { console.error('--run-dir required'); process.exit(1) }
    ;(async () => {
      try {
        const state = await loadState(runDir, { runId: 'smoke', qaPlanPath: '', envs: null })
        await runProfileCollection(state, {
          runDir,
          registryPath,
          cliDefault: null,
          flagOverrides: {},
          runtimeProfiles: {},
          supportingOverrides: {},
        })
      } catch (err) {
        if (err?.type === 'SpawnSignal') {
          console.log(`SPAWN_MANIFEST: ${err.manifestPath}`)
          process.exit(0)
        }
        console.error(err.message)
        process.exit(1)
      }
    })()
  } else {
    main().catch((err) => {
      console.error(err.message)
      process.exit(1)
    })
  }
}

// ---------------------------------------------------------------------------
// Post-dispatch helpers: scenario metadata write + verification (Block 1 / 3)
// ---------------------------------------------------------------------------

/**
 * I/O: write scenario_meta_<id>.json to runDir.
 * Called by the orchestrator agent after each scenario dispatch (via SKILL.md instruction),
 * and exported for use in tests as a fixture helper.
 *
 * @param {string} runDir - Absolute path to the run directory
 * @param {string} scenarioId - e.g. 'scenario-03'
 * @param {object} fields - { wiki_articles, lessons_in, lessons_out, agent_name,
 *                            agent_runtime, fallback_used, started_at, completed_at }
 */
export async function writeScenarioMeta(runDir, scenarioId, fields = {}) {
  const meta = {
    scenario_id: scenarioId,
    wiki_articles: fields.wiki_articles ?? 0,
    lessons_in: fields.lessons_in ?? 0,
    lessons_out: fields.lessons_out ?? 0,
    agent_name: fields.agent_name ?? 'qa-scenario-executor',
    agent_runtime: fields.agent_runtime ?? 'copilot',
    fallback_used: fields.fallback_used ?? false,
    started_at: fields.started_at ?? null,
    completed_at: fields.completed_at ?? null,
  }
  await writeJson(join(runDir, `scenario_meta_${scenarioId}.json`), meta)
}

/**
 * I/O: verify scenario_meta_<id>.json for silent-fallback usage.
 * Returns null when the file is absent (pre-change run compat — no false positive).
 * Returns a result object when the file is present: degraded=true when fallback_used=true
 * and allowFallback=false; degraded=false otherwise. Always includes fallback_used so
 * callers can log it accurately without re-reading the meta file.
 *
 * @param {string} runDir
 * @param {string} scenarioId
 * @param {{ allowFallback?: boolean }} opts
 * @returns {Promise<null | { degraded: boolean, fallback_used: boolean, reason?: string, scenario_id?: string, expected_agent?: string, actual_runtime?: string }>}
 */
export async function verifyScenarioMeta(runDir, scenarioId, { allowFallback = false } = {}) {
  const metaPath = join(runDir, `scenario_meta_${scenarioId}.json`)
  const meta = await readJson(metaPath, null)
  if (!meta) return null  // pre-change run: meta absent — skip, no false positive
  if (meta.fallback_used && !allowFallback) {
    return {
      degraded: true,
      fallback_used: true,
      reason: 'named_agent_fallback',
      scenario_id: scenarioId,
      expected_agent: meta.agent_name ?? 'qa-scenario-executor',
      actual_runtime: meta.agent_runtime ?? 'general-purpose',
    }
  }
  return { degraded: false, fallback_used: meta.fallback_used ?? false }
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
