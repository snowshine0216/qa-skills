// skills/qa-browser-test/scripts/lib/review/reviewStage.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the review stage driver, runReview. A 176-line function
// that byte-identity forbids splitting further, so this module is born over
// the 200-line ratchet threshold (a "relocation-born" oversizedModules entry —
// see baseline.json / progress.md). Delegates to the sibling review/ modules
// created in this same slice: coverageGate.mjs (the deterministic v2
// structural gate), shardedGateRouting.mjs (ownership-routed gate-violation
// handling for a canonical/sharded progress store), reviewDispatch.mjs (the
// v2 sharded qualitative review dispatch), and reviewExhaustionHandlers.mjs
// (the review_exhausted operator-choice flow) — plus
// coverage-contract/v3RolloutGuard.mjs, hoisted in this same slice for the
// same reason spawnSignal.mjs and stageLimits.mjs were (see v3RolloutGuard.mjs's
// own header).
import { join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import { readJson, writeJson, fileExists, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry, formatProblemEntry } from '../run-context/debugLog.mjs'
import { beginStageWithEvent, finishStageWithEvent, resetStage, saveState } from '../run-context/workflowState.mjs'
import { readEvents, appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { assertV3ManifestIntegrity } from '../coverage-contract/v3ManifestIntegrity.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildRubrics, parseReviewResult, buildRewriteFeedback } from './reviewRubrics.mjs'
import { buildReviewPrompt } from './reviewPromptBuilder.mjs'
import { legacyReviewResultFile } from './shardedReviewStage.mjs'
import { assertV3RolloutMode } from '../coverage-contract/v3RolloutGuard.mjs'
import { runCoverageGate, handleGateViolation } from './coverageGate.mjs'
import { routeShardedGateViolation } from './shardedGateRouting.mjs'
import { dispatchShardedReview } from './reviewDispatch.mjs'
import { handleReviewExhausted } from './reviewExhaustionHandlers.mjs'

// Exported for in-process regression coverage of the review loop's failure paths
// (reviewExhaustion.test.mjs), matching the existing runProfileCollection /
// runObjectCreation stage handlers. STAGE_HANDLERS (stageDispatch.mjs) is the production caller.
export async function runReview(state, opts) {
  const { task, run } = state
  if (task.stages.review.status === 'completed') return state

  // Enforced v3 is a validated, digest-bound machine contract; Stage 3 did not
  // generate editable planner prose, so the legacy qualitative plan-review loop
  // has no artifact to review. Preserve the explicit user approval stage while
  // completing this inapplicable reviewer stage deterministically.
  const frozenManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (frozenManifest?.coverage_contract_version === 3) {
    assertV3RolloutMode()
    assertV3ManifestIntegrity(frozenManifest)
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(
      task,
      run,
      'review',
      { runDir: opts.runDir },
    )
    return { ...state, task: completedTask, run: completedRun }
  }

  const iteration = task.review_iteration ?? 0

  // Deterministic, non-waivable structural gate — ALWAYS checked first, on every
  // entry (fresh dispatch or resume), before any qualitative review logic runs.
  // v1 runs (no manifest) are a complete no-op here (gate stays null). `progress`
  // (whenever gate is non-null, progress is too — see runCoverageGate) is reused
  // below instead of a second, redundant readProgress call.
  const { manifest, gate, qaPlanText, progress } = await runCoverageGate(opts.runDir)
  if (gate && !gate.ok) {
    // Task 15: only a genuinely canonical/sharded progress store gets the
    // ownership-routed treatment (scoped shard rewrite, or a typed STOP for a
    // source blocker/internal defect) — v1 (no manifest) and the TRANSITIONAL
    // shape (a v2 manifest whose progress has not yet migrated off the legacy
    // monolith — progressRepository.mjs's documented coexistence case) both stay
    // on the pre-existing whole-document handleGateViolation path, unchanged.
    return progress?.format === 'sharded'
      ? await routeShardedGateViolation(state, opts, gate, progress)
      : await handleGateViolation(state, opts, gate)
  }

  // Coverage-contract v2 (Task 14, Increment 3 — "Add structured per-shard
  // qualitative review"): the ENTIRE per-target dispatch/settle/promote state
  // machine lives in shardedReviewStage.mjs — a narrow call, not a second copy
  // of it here (mirrors runTestPlan's own delegation to runProgressPlanningStage).
  // A manifest alone is not sufficient — progressRepository.mjs's own contract
  // allows a TRANSITIONAL state where a v2 manifest exists but progress is still
  // the legacy monolithic test_progress.md (not yet migrated to the canonical
  // sharded store — reviewExhaustion.test.mjs's fixtures are exactly this shape).
  // Only a genuinely canonical/sharded progress store gets the structured
  // per-shard/header review; everything else (v1, and this transitional shape)
  // falls through untouched to the pre-existing Markdown review loop below.
  if (manifest && progress?.format === 'sharded') {
    return await dispatchShardedReview(state, opts)
  }

  // Read spawn events once — used for retry guard and attempt numbering below.
  const rvSpawnCount = (await readEvents(opts.runDir))
    .filter(e => e.kind === 'spawn' && e.stage === 'review').length

  // Resume check: if stage is in_progress and review output exists, parse and decide
  if (task.stages.review.status === 'in_progress') {
    const reviewPath = legacyReviewResultFile(opts.runDir)
    const reviewExists = await fileExists(reviewPath)
    if (reviewExists) {
      const reviewText = await readFile(reviewPath, 'utf8')
      const reviewResult = parseReviewResult(reviewText)

      if (reviewResult && reviewResult.verdict === 'PASS') {
        const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'review', { runDir: opts.runDir })
        return { ...state, task: completedTask, run: completedRun }
      }

      // Fail-closed fix (Task 5): unparseable reviewer output used to be silently
      // treated as PASS. It is now always an ERROR — subject to the same 3-round
      // retry/exhaustion flow as an ordinary FAIL, never a silent completion.
      if (!reviewResult) {
        console.log(`[review:parse] Could not extract scores from review output. Treating as an ERROR, not PASS.`)
        await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
          'Could not parse review result — treated as an error, not PASS.',
          'Reviewer must return a ```json block with "scores" and "findings".',
        ))
      }

      if (iteration >= 3) {
        return await handleReviewExhausted(state, opts, { reviewText, reviewResult, manifest, gateOk: gate ? gate.ok : true })
      }

      // FAIL (or unparseable) and iterations < 3: write feedback and reset for rewrite
      console.log(reviewResult
        ? `[review] FAIL (score ${reviewResult.rawScore}, iteration ${iteration + 1}/3). Resetting for rewrite.`
        : `[review] Unparseable output (iteration ${iteration + 1}/3). Resetting for rewrite.`)
      const feedback = reviewResult
        ? buildRewriteFeedback(reviewResult)
        : '## Review Feedback (Error: unparseable reviewer output)\n\nYour previous review response could not be parsed. Return a ```json code block containing "scores" (per rubric id) and "findings".'
      await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')

      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:loop', {
        score: reviewResult?.rawScore ?? null,
        verdict: reviewResult?.verdict ?? 'UNPARSEABLE',
        iteration: iteration + 1,
        failingCriteria: reviewResult
          ? Object.entries(reviewResult.scores).filter(([, v]) => v < 7).map(([k]) => k).join(', ')
          : '(unparseable)',
      }))

      // Reset stages for rewrite
      let resetTask = resetStage(task, 'test_plan')
      resetTask = resetStage(resetTask, 'review')
      resetTask = { ...resetTask, review_iteration: iteration + 1 }

      await saveState({ ...state, task: resetTask, run })
      return { ...state, task: resetTask, run }
    }

    // Review output missing after prior spawn — check retry limit
    if (rvSpawnCount >= MAX_SPAWN_ATTEMPTS) {
      const msg = `review stage failed after ${rvSpawnCount} spawn attempts. Missing: review_result.md`
      await debugAppend(opts.runDir, formatProblemEntry(nowIso(), msg,
        'Subagent failed to write output file — check absolute path and directory permissions.'))
      throw new Error(msg)
    }
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `review output missing after spawn attempt ${rvSpawnCount}. Missing: review_result.md`,
      `Re-emitting spawn manifest (attempt ${rvSpawnCount + 1}/${MAX_SPAWN_ATTEMPTS}).`,
    ))
  }

  // Read the test plan for review
  const testPlanMd = (await readProgress(opts.runDir)).assembledText

  // Read the objects manifest for review context
  const objectsToCreate = await readObjectsManifest(opts.runDir)

  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'review' })

  const rubrics = buildRubrics()
  const prompt = buildReviewPrompt({
    testPlanText: testPlanMd, rubrics, objectsToCreate, strategyTestRunDir,
    manifest, sourcePlanText: qaPlanText,
  })

  // Debug: review dispatch
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:dispatch', {
    rubricCount: rubrics.length,
    iteration,
    coverageContractV2: !!manifest,
  }))

  const spawnManifest = {
    requests: [{
      openclaw: {
        agentName: 'qa-test-reviewer',
        args: {
          label: 'test-plan-review',
          task: prompt,
          output_file: legacyReviewResultFile(opts.runDir),
          output_format: 'markdown',
        },
      },
    }],
  }

  const manifestPath = join(opts.runDir, 'spawn_manifest_review.json')
  await writeJson(manifestPath, spawnManifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'review', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'review', subagent: 'qa-test-reviewer',
    attempt: rvSpawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
