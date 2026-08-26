import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildStepRecord } from '../../../../../lib/run-trace/events.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { ensureStageOpen, finishStage } from '../pipeline/stageLifecycle.mjs'

const BIND = 'bind'
export const NOT_APPLICABLE = 'not_applicable'

export async function closeNotApplicableBind({ runDir, runId, task, save }) {
  if (task.stages?.bind?.status === 'completed') return { task }
  const opened = await ensureStageOpen({ runDir, runId, stage: BIND, task })
  await appendTrace(runDir, buildStepRecord({
    runId,
    stage: BIND,
    attempt: opened.attempt,
    timestamp: nowIso(),
    name: NOT_APPLICABLE,
    status: 'ok',
    reason: 'no binding requirements',
  }))
  const finished = await finishStage({
    runDir, runId, stage: BIND, task: opened.task, attempt: opened.attempt,
  })
  await save(finished.task)
  return { task: finished.task }
}
