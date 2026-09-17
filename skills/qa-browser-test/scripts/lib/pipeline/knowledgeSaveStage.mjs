// skills/qa-browser-test/scripts/lib/pipeline/knowledgeSaveStage.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/) relocated the
// knowledge_save stage driver here verbatim from runStage.mjs. runKnowledgeSave
// has since been decomposed under the qa-browser-test size ratchet: how the
// finalize result and an unusable binding are READ moved to
// knowledgeFinalizeOutcome.mjs, and promotion-summary projection to
// knowledgePromotionSummary.mjs, leaving the order of the guards here —
// characterized by test/pipeline/knowledgeSaveStageOrdering.test.mjs.
//
// This stage never fails a run. Every problem it meets becomes a `skipped` with a
// recorded reason, because knowledge capture is not worth losing a completed test
// run over. It also does not PERSIST: it returns the new task/run and its caller
// (pipeline/stageDispatch.mjs) saves.

import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { assertStrategyTestRunUsable, resolveStrategyTestRunDir } from '../../../../../lib/strategy-test/runBinding.mjs'
import { classifyFinalizeResult, unusableBindingReason } from './knowledgeFinalizeOutcome.mjs'
import { readPromotionSummary } from './knowledgePromotionSummary.mjs'

// I/O: the two terminal transitions, each written out three times before. `skipped`
// carries a reason; `completed` never does. Neither persists — the caller saves.
const finishAs = async (state, task, run, opts, extra) => {
  const { task: t, run: r } = await finishStageWithEvent(task, run, 'knowledge_save', {
    runDir: opts.runDir, ...extra, attempt: stageAttemptFor(task, 'knowledge_save'),
  })
  return { ...state, task: t, run: r }
}
const skipStage = (state, task, run, opts, skipped_reason) =>
  finishAs(state, task, run, opts, { status: 'skipped', skipped_reason })

const completeStage = async (state, task, run, opts, strategyTestRunDir) => {
  const promotionSummary = await readPromotionSummary(strategyTestRunDir)
  return finishAs(state, task, run, opts, {
    stageDetails: { promotion_summary: promotionSummary },
  })
}

export async function runKnowledgeSave(state, opts) {
  const { task, run } = state
  const stage = task.stages.knowledge_save
  if (stage?.status === 'completed' || stage?.status === 'skipped') return state

  const repoRoot = resolveRepoRoot()
  const stCli = join(repoRoot, 'bin', 'strategy-test-run')

  // Idempotent: if finalize already ran, mark completed without re-running. This MUST come
  // before the Phase 1c usability check below: a finalized run is deliberately no longer
  // `active`, so asserting usability first would turn every legitimate resume into a skip.
  // resolveStrategyTestRunDir is the non-throwing read (absolute wins; legacy relative
  // resolves against this checkout).
  const boundRunDir = resolveStrategyTestRunDir(run, repoRoot)
  if (boundRunDir !== null && existsSync(join(boundRunDir, 'cost_report.json'))) {
    return completeStage(state, task, run, opts, boundRunDir)
  }

  // Phase 1c (BCIN-8194): an unusable binding must be LOUD — see unusableBindingReason.
  let strategyTestRunDir
  try {
    strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot, stage: 'knowledge_save' })
  } catch (err) {
    console.error(`[knowledge_save] SKIPPED — this run captured no durable knowledge:\n${err.message}`)
    return skipStage(state, task, run, opts, unusableBindingReason(err))
  }

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'knowledge_save', {
    runDir: opts.runDir, attempt: stageAttemptFor(task, 'knowledge_save'),
  })

  const spawnFinalize = opts.spawnFinalize ?? (() => spawnSync(
    process.execPath,
    [stCli, 'finalize', strategyTestRunDir, '--repo-root', repoRoot, '--json'],
    { encoding: 'utf8', timeout: 30 * 60 * 1000 },
  ))
  const result = spawnFinalize()
  const failure = classifyFinalizeResult(result, { stCli, strategyTestRunDir, repoRoot })
  if (failure) {
    for (const line of failure.logLines) console.log(line)
    return skipStage(state, updatedTask, updatedRun, opts, failure.reason)
  }

  return completeStage(state, updatedTask, updatedRun, opts, strategyTestRunDir)
}
