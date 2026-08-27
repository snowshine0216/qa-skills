// I/O: ci_run gate. One trigger. Red is failStage exit 3, not a halt.
import { ensureStageOpen, failStage, finishStage } from '../pipeline/stageLifecycle.mjs'
import { CiError } from './ciError.mjs'
import { confirmCiRun } from './confirmCiRun.mjs'
import { recordGate } from '../trace/stageEvidence.mjs'

export async function driveCiRun({ runDir, runId, task, save, env }) {
  if (task.stages?.ci_run?.status === 'completed') return { task }
  if (task.stages?.ci_run?.status === 'failed') {
    return { task, fail: { stderr: task.stages.ci_run.error || 'ci_run failed' } }
  }
  const opened = await ensureStageOpen({ runDir, runId, stage: 'ci_run', task })
  try {
    const result = await confirmCiRun({ runDir, task: opened.task, env })
    await recordGate({
      runDir,
      runId,
      stage: 'ci_run',
      attempt: opened.attempt,
      gate: 'ci_green',
      verdict: result.green ? 'pass' : 'fail',
      violations: result.green ? [] : [result.reason],
    })
    if (result.green) {
      const finished = await finishStage({
        runDir, runId, stage: 'ci_run', task: opened.task, attempt: opened.attempt,
      })
      await save(finished.task)
      return { task: finished.task }
    }
    const failed = await failStage({
      runDir, runId, stage: 'ci_run', task: opened.task, attempt: opened.attempt,
      error: result.reason,
    })
    await save(failed.task)
    return { task: failed.task, fail: { stderr: result.reason } }
  } catch (error) {
    if (!(error instanceof CiError)) throw error
    await recordGate({
      runDir,
      runId,
      stage: 'ci_run',
      attempt: opened.attempt,
      gate: 'ci_green',
      verdict: 'fail',
      violations: [error.message],
    })
    const failed = await failStage({
      runDir, runId, stage: 'ci_run', task: opened.task, attempt: opened.attempt,
      error: error.message,
    })
    await save(failed.task)
    return { task: failed.task, fail: { stderr: error.message } }
  }
}
