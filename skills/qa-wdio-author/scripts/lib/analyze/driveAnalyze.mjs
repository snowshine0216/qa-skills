import { fileExists } from '../../../../../lib/json-io.mjs'
import { contractDraftPath } from '../contract/paths.mjs'
import { ensureStageOpen, finishStage, haltStage } from '../pipeline/stageLifecycle.mjs'
import { analyzeHaltMarkdown, formatAnalyzeHalt } from '../halt/analyzeHalt.mjs'
import { writeAnalyzeHalt } from '../halt/writeHalt.mjs'
import { persistValidationFeedback } from './persistValidation.mjs'
import { promoteDraft } from './promoteDraft.mjs'
import { analyzeAttempt, featureOf } from './requestContext.mjs'
import { spawnPlanner } from './spawnPlanner.mjs'

const STAGE = 'analyze'
const ATTEMPT_CEILING = 2

export async function driveAnalyze({
  runDir, runId, parsed, task, save, checkoutRoot,
}) {
  if (task.stages?.analyze?.status === 'completed') return { task }
  const opened = await ensureStageOpen({ runDir, runId, stage: STAGE, task })
  const present = await fileExists(contractDraftPath(runDir))
  if (!present) {
    return spawnPlanner({
      runDir, runId, parsed, task: opened.task, save, checkoutRoot,
      attempt: opened.attempt,
    })
  }
  return settleDraft({
    runDir, runId, parsed, task: opened.task, save, checkoutRoot,
    attempt: opened.attempt,
  })
}

async function settleDraft({
  runDir, runId, parsed, task, save, checkoutRoot, attempt,
}) {
  const promoted = await promoteDraft({ runDir, feature: featureOf(parsed, task) })
  if (promoted.ok) {
    const finished = await finishStage({ runDir, runId, stage: STAGE, task, attempt })
    await save(finished.task)
    return { task: finished.task }
  }
  const current = analyzeAttempt(task)
  await persistValidationFeedback({
    runDir, errors: promoted.errors, attempt: current,
  })
  if (current < ATTEMPT_CEILING) {
    return spawnPlanner({
      runDir, runId, parsed, task, save, checkoutRoot, attempt,
    })
  }
  return haltAnalyze({
    runDir, runId, parsed, task, save, errors: promoted.errors, attempt,
  })
}

async function haltAnalyze({ runDir, runId, parsed, task, save, errors, attempt }) {
  const halt = formatAnalyzeHalt({
    feature: featureOf(parsed, task),
    runId,
    errors,
  })
  await writeAnalyzeHalt(runDir, analyzeHaltMarkdown(halt))
  const halted = await haltStage({
    runDir, runId, stage: STAGE, task, reason: halt, attempt,
  })
  await save(halted.task)
  return { task: halted.task, halt }
}
