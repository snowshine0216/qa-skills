// I/O: local_run stage. Green closes; red failStage (exit 3, not a halt).
import { readJson } from '../../../../../lib/json-io.mjs'
import { resolveWdioWorktree } from '../author/paths.mjs'
import { contractPath } from '../contract/paths.mjs'
import { ensureStageOpen, failStage, finishStage } from '../pipeline/stageLifecycle.mjs'
import { confirmLocalRun } from './confirmLocalRun.mjs'
import { recordGate } from '../trace/stageEvidence.mjs'

export async function driveLocalRun({
  runDir, runId, task, save, env, verifyPolicyFn, changedPathsFn,
}) {
  if (task.stages?.local_run?.status === 'completed') return { task }
  const opened = await ensureStageOpen({ runDir, runId, stage: 'local_run', task })
  const contract = await readJson(contractPath(runDir), null)
  const result = await confirmLocalRun({
    worktreePath: resolveWdioWorktree(env),
    contract,
    task: opened.task,
    baseUrl: task.env_url,
    username: task.automation_user,
    roleEnv: task.role_env,
    runDir,
    env,
    verifyPolicyFn,
    changedPathsFn,
  })
  await recordGate({
    runDir,
    runId,
    stage: 'local_run',
    attempt: opened.attempt,
    gate: 'local_green',
    verdict: result.verdict.green ? 'pass' : 'fail',
    violations: result.verdict.green ? [] : [result.verdict.reason],
  })
  if (result.verdict.green) {
    const finished = await finishStage({
      runDir, runId, stage: 'local_run', task: opened.task, attempt: opened.attempt,
    })
    await save(finished.task)
    return { task: finished.task }
  }
  const failed = await failStage({
    runDir, runId, stage: 'local_run', task: opened.task, attempt: opened.attempt,
    error: result.verdict.reason,
  })
  await save(failed.task)
  return { task: failed.task, fail: { stderr: result.verdict.reason } }
}
