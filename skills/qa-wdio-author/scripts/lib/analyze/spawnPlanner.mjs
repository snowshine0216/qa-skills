import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { pauseStage } from '../pipeline/stageLifecycle.mjs'
import { contractDraftPath, sourceInventoryPath } from '../contract/paths.mjs'
import { classifyRequest } from './classifyRequest.mjs'
import { fillPlannerTask } from './fillPlannerTask.mjs'
import {
  buildPlannerManifest,
  plannerManifestPath,
  plannerPromptSidecarPath,
} from './buildPlannerManifest.mjs'
import {
  analyzeAttempt,
  checkoutRootOf,
  featureOf,
  qaPlanPathOf,
  requestTextOf,
  withAnalyzeAttempt,
} from './requestContext.mjs'

export async function spawnPlanner({
  runDir, runId, parsed, task, save, checkoutRoot, attempt,
}) {
  const stamped = withAnalyzeAttempt(task, analyzeAttempt(task) + 1)
  const outputFile = contractDraftPath(runDir)
  const requestText = requestTextOf(parsed, stamped)
  const classified = classifyRequest(requestText)
  const taskText = fillPlannerTask({
    feature: featureOf(parsed, stamped),
    requestText,
    requestKind: classified.kind,
    requestValue: classified.value,
    qaPlanPath: qaPlanPathOf(parsed, stamped),
    checkoutRoot: checkoutRootOf(checkoutRoot),
    inventoryPath: sourceInventoryPath(runDir),
    draftPath: outputFile,
  })
  await writeFileAtomic(plannerPromptSidecarPath(outputFile), taskText)
  const manifestPath = plannerManifestPath(runDir)
  await writeJsonAtomic(manifestPath, buildPlannerManifest({
    runDir, taskText, outputFile,
  }))
  const paused = await pauseStage({
    runDir, runId, stage: 'analyze', task: stamped, attempt, manifestPath,
  })
  await save(paused.task)
  return { task: paused.task, spawn: { manifestPath } }
}
