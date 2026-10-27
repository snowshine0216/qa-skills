import { fileExists } from '../../../../../lib/json-io.mjs'
import { contractDraftPath } from '../contract/paths.mjs'
import { ensureStageOpen, finishStage, haltStage } from '../pipeline/stageLifecycle.mjs'
import { analyzeHaltMarkdown, formatAnalyzeHalt } from '../halt/analyzeHalt.mjs'
import { writeAnalyzeHalt } from '../halt/writeHalt.mjs'
import { persistValidationFeedback } from './persistValidation.mjs'
import { promoteDraft } from './promoteDraft.mjs'
import { analyzeAttempt, featureOf } from './requestContext.mjs'
import { completePlannerCall, spawnPlanner } from './spawnPlanner.mjs'
import { capturePlanFeedback } from '../plan/capturePlanFeedback.mjs'
import { recordGate } from '../trace/stageEvidence.mjs'

const STAGE = 'analyze'
const ATTEMPT_CEILING = 2

export async function driveAnalyze({
  runDir, runId, parsed, task, save, checkoutRoot,
}) {
  const captured = await capturePlanFeedback({ runDir, parsed, task, save })
  const current = captured.task
  if (current.stages?.analyze?.status === 'completed') return { task: current }
  const opened = await ensureStageOpen({ runDir, runId, stage: STAGE, task: current })
  const present = await fileExists(contractDraftPath(runDir))
  if (!present) {
    return spawnPlanner({
      runDir, runId, parsed, task: opened.task, save, checkoutRoot,
      attempt: opened.attempt,
      incrementRound: analyzeAttempt(opened.task) === 0,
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
  await completePlannerCall({ runDir, runId, task, attempt })
  const promoted = await promoteDraft({ runDir, feature: featureOf(parsed, task) })
  await recordGate({
    runDir,
    runId,
    stage: STAGE,
    attempt,
    gate: 'contract_validation',
    verdict: promoted.ok ? 'pass' : 'fail',
    violations: promoted.errors,
  })
  if (promoted.ok) {
    const finished = await finishStage({ runDir, runId, stage: STAGE, task, attempt })
    await save(finished.task)
    return { task: finished.task }
  }
  if (promoted.gap) return haltAnalyze({ runDir, runId, parsed, task, save, errors: promoted.errors, attempt })
  const current = analyzeAttempt(task)
  await persistValidationFeedback({
    runDir, errors: promoted.errors, attempt: current,
  })
  if (current < ATTEMPT_CEILING) {
    return spawnPlanner({
      runDir, runId, parsed, task, save, checkoutRoot, attempt,
      incrementRound: true,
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
