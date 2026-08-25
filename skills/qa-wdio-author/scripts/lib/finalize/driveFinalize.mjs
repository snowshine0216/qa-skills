// I/O: finalize only after CI-green. Unmanaged dirs skip the durable twin.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { COST_EVENTS_FILENAME, generateRunReport } from '../../../../../lib/run-trace/reportIo.mjs'
import { pointLatestAtRun, stampFinalizeProvenance } from '../../../../../lib/run-trace/stampProvenance.mjs'
import { TRACE_PIPELINE } from '../pipeline/stagePipeline.mjs'
import { saveState } from '../pipeline/runState.mjs'
import { ensureStageOpen, finishStage } from '../pipeline/stageLifecycle.mjs'

export async function driveFinalize({ runDir, runId, task, run, mainRoot }) {
  if (task.stages?.finalize?.status === 'completed') {
    return { task, run, durableSkipped: null }
  }
  const opened = await ensureStageOpen({ runDir, runId, stage: 'finalize', task })
  const stamped = stampFinalizeProvenance({ ...run }, { mainRoot })
  const finalizedRun = { ...stamped, finalized_at: nowIso() }
  const finished = await finishStage({
    runDir, runId, stage: 'finalize', task: opened.task, attempt: opened.attempt,
  })
  await saveState(runDir, { task: finished.task, run: finalizedRun })
  const generated = generateRunReport({
    runDir,
    pipeline: TRACE_PIPELINE,
    costEventsFilename: COST_EVENTS_FILENAME,
  })
  pointLatestAtRun(runDir)
  return {
    task: finished.task,
    run: finalizedRun,
    durableSkipped: generated.durableSkipped || null,
  }
}
