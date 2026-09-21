// I/O: pr stage. Green closes; git/gh fail is failStage (exit 3, not a halt).
import { readJson } from '../../../../../lib/json-io.mjs'
import { resolveWdioWorktree } from '../author/paths.mjs'
import { contractPath } from '../contract/paths.mjs'
import { ensureStageOpen, failStage, finishStage } from '../pipeline/stageLifecycle.mjs'
import { confirmPr } from './confirmPr.mjs'
import { PrError } from './prError.mjs'
import { recordGate } from '../trace/stageEvidence.mjs'

export async function drivePr({
  runDir, runId, task, save, env, verifyPolicyFn, changedPathsFn,
}) {
  if (task.stages?.pr?.status === 'completed' && task.pr_url) return { task }
  const opened = await ensureStageOpen({ runDir, runId, stage: 'pr', task })
  try {
    const contract = await readJson(contractPath(runDir), null)
    const result = await confirmPr({
      worktreePath: resolveWdioWorktree(env),
      runDir,
      env,
      contract,
      task: opened.task,
      verifyPolicyFn,
      changedPathsFn,
    })
    await recordGate({
      runDir,
      runId,
      stage: 'pr',
      attempt: opened.attempt,
      gate: 'pr_identity',
      verdict: 'pass',
    })
    const stamped = { ...opened.task, pr_url: result.url }
    const finished = await finishStage({
      runDir, runId, stage: 'pr', task: stamped, attempt: opened.attempt,
    })
    await save(finished.task)
    return { task: finished.task }
  } catch (error) {
    if (!(error instanceof PrError)) throw error
    await recordGate({
      runDir,
      runId,
      stage: 'pr',
      attempt: opened.attempt,
      gate: 'pr_identity',
      verdict: 'fail',
      violations: [error.message],
    })
    const failed = await failStage({
      runDir, runId, stage: 'pr', task: opened.task, attempt: opened.attempt,
      error: error.message,
    })
    await save(failed.task)
    return { task: failed.task, fail: { stderr: error.message } }
  }
}
