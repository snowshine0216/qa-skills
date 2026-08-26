// I/O: finalize only after local+CI completed. Unmanaged dirs skip the durable twin.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { COST_EVENTS_FILENAME, generateRunReport } from '../../../../../lib/run-trace/reportIo.mjs'
import { pointLatestAtRun, stampFinalizeProvenance } from '../../../../../lib/run-trace/stampProvenance.mjs'
import { pipelineForRun } from '../pipeline/stagePipeline.mjs'
import { saveState } from '../pipeline/runState.mjs'
import { ensureStageOpen, finishStage } from '../pipeline/stageLifecycle.mjs'
import { recordFinalizeReport } from '../trace/stageEvidence.mjs'

function isCompleted(task, stage) {
  return task?.stages?.[stage]?.status === 'completed'
}

export async function driveFinalize({ runDir, runId, task, run, mainRoot }) {
  if (isCompleted(task, 'finalize')) {
    return { task, run, durableSkipped: null }
  }
  if (!isCompleted(task, 'local_run') || !isCompleted(task, 'ci_run')) {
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
    pipeline: pipelineForRun(finalizedRun),
    costEventsFilename: COST_EVENTS_FILENAME,
  })
  await recordFinalizeReport({
    runDir,
    runId,
    attempt: finished.attempt,
    report: generated.report,
  })
  pointLatestAtRun(runDir)
  return {
    task: finished.task,
    run: finalizedRun,
    durableSkipped: generated.durableSkipped || null,
  }
}
