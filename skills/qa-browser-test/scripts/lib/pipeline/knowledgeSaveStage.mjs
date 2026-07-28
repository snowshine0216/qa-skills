// skills/qa-browser-test/scripts/lib/pipeline/knowledgeSaveStage.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the knowledge_save stage driver, runKnowledgeSave.

import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { assertStrategyTestRunUsable, resolveStrategyTestRunDir } from '../../../../../lib/strategy-test/runBinding.mjs'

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
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'knowledge_save', { runDir: opts.runDir })
    return { ...state, task: completedTask, run: completedRun }
  }

  // Phase 1c (BCIN-8194): this skip is how the run silently lost every finding. A binding
  // that is missing, stranded in a deleted worktree, or no longer active must be LOUD —
  // recorded in task.json with its real reason AND printed — never a 40ms no-op nobody sees.
  let strategyTestRunDir
  try {
    strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot, stage: 'knowledge_save' })
  } catch (err) {
    console.error(`[knowledge_save] SKIPPED — this run captured no durable knowledge:\n${err.message}`)
    const { task: skippedTask, run: skippedRun } = await finishStageWithEvent(task, run, 'knowledge_save', {
      runDir: opts.runDir, status: 'skipped', skipped_reason: err.message.split('\n')[0].slice(0, 300),
    })
    return { ...state, task: skippedTask, run: skippedRun }
  }

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'knowledge_save', { runDir: opts.runDir })

  const result = spawnSync(process.execPath, [stCli, 'finalize', strategyTestRunDir, '--repo-root', repoRoot, '--json'], { encoding: 'utf8', timeout: 30 * 60 * 1000 })
  if (result.signal === 'SIGTERM') {
    console.log(`[knowledge_save] finalize timed out after 30 minutes — check status: ${stCli} finalize ${strategyTestRunDir}`)
    const { task: skippedTask, run: skippedRun } = await finishStageWithEvent(updatedTask, updatedRun, 'knowledge_save', { runDir: opts.runDir, status: 'skipped', skipped_reason: 'finalize timed out after 30 minutes' })
    return { ...state, task: skippedTask, run: skippedRun }
  }
  if (result.status !== 0) {
    const errOut = [result.error?.message, result.stderr, result.stdout].filter(Boolean).join('\n')
    console.log(`[knowledge_save] finalize failed: ${errOut.split('\n')[0]}`)
    console.log(`[knowledge_save] retry: ${stCli} finalize ${strategyTestRunDir} --repo-root ${repoRoot} --json`)
    const { task: skippedTask, run: skippedRun } = await finishStageWithEvent(updatedTask, updatedRun, 'knowledge_save', { runDir: opts.runDir, status: 'skipped', skipped_reason: errOut.split('\n')[0].slice(0, 200) })
    return { ...state, task: skippedTask, run: skippedRun }
  }

  const { task: completedTask, run: completedRun } = await finishStageWithEvent(updatedTask, updatedRun, 'knowledge_save', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}
