import { readFile } from 'node:fs/promises'
import { writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { pauseStage } from '../pipeline/stageLifecycle.mjs'
import {
  automationRequirementsPath,
  contractDraftPath,
  e2eSuggestionsExtractPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackMarkdownPath,
  sourceInventoryPath,
} from '../contract/paths.mjs'
import { normalizationDraftPath } from './planNormalization.mjs'
import { classifyRequest } from './classifyRequest.mjs'
import { reuseEvidencePath } from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'
import { fillPlannerTask } from './fillPlannerTask.mjs'
import {
  buildPlannerManifest,
  plannerAgentLabel,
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
import {
  recordLlmCompletion,
  recordLlmDispatch,
  recordPromptSidecar,
} from '../trace/llmTrace.mjs'

const STAGE = 'analyze'
const AGENT_NAME = 'qa-wdio-planner'

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

async function writePlannerPrompt(outputFile, taskText) {
  try {
    await writeFileAtomic(plannerPromptSidecarPath(outputFile), taskText)
    return { written: true, reason: null }
  } catch (error) {
    return { written: false, reason: `${error.name}: ${error.message}` }
  }
}

function revisionPaths(runDir, task) {
  const round = Number(task?.plan_feedback_round) || 0
  if (round < 1) {
    return { priorContractPath: '', priorPlanPath: '', planFeedbackPath: '' }
  }
  return {
    priorContractPath: historyContractPath(runDir, round),
    priorPlanPath: historyPlanPath(runDir, round),
    planFeedbackPath: planFeedbackMarkdownPath(runDir, round),
  }
}

function plannerTaskText({ runDir, parsed, task, checkoutRoot, outputFile }) {
  const requestText = requestTextOf(parsed, task)
  const classified = classifyRequest(requestText)
  return fillPlannerTask({
    feature: featureOf(parsed, task),
    requestText,
    requestKind: classified.kind,
    requestValue: classified.value,
    qaPlanPath: task.plan_input?.text_path || qaPlanPathOf(parsed, task),
    planInput: task.plan_input,
    normalizationPath: normalizationDraftPath(runDir),
    qaRun: task.qa_run,
    contractSchemaVersion: parsed.contractSchemaVersion,
    extractPath: e2eSuggestionsExtractPath(runDir),
    checkoutRoot: checkoutRootOf(checkoutRoot),
    inventoryPath: sourceInventoryPath(runDir),
    reuseEvidencePath: reuseEvidencePath(runDir),
    draftPath: outputFile,
    requirementsPath: automationRequirementsPath(runDir),
    ...revisionPaths(runDir, task),
  })
}

async function recordPlannerDispatch(fields) {
  const { runDir, runId, attempt, round, outputFile, manifestPath, promptWritten, promptReason } = fields
  await recordPromptSidecar(runDir, {
    runId, stage: STAGE, attempt, outputFile, written: promptWritten, reason: promptReason,
  })
  await recordLlmDispatch(runDir, {
    runId,
    stage: STAGE,
    attempt,
    agentId: plannerAgentLabel(round),
    agentName: AGENT_NAME,
    outputFile,
    manifestPath,
    promptWritten,
  })
}

export async function completePlannerCall({ runDir, runId, task, attempt }) {
  const outputFile = contractDraftPath(runDir)
  const output = await readIfPresent(outputFile)
  await recordLlmCompletion(runDir, {
    runId,
    stage: STAGE,
    attempt,
    agentId: plannerAgentLabel(analyzeAttempt(task) || 1),
    agentName: AGENT_NAME,
    outputFile,
    manifestPath: plannerManifestPath(runDir),
    output,
    lifecycle: output === null ? 'failed' : 'completed',
  })
}

export async function spawnPlanner({
  runDir, runId, parsed, task, save, checkoutRoot, attempt, incrementRound,
}) {
  const round = incrementRound ? analyzeAttempt(task) + 1 : analyzeAttempt(task)
  const stamped = withAnalyzeAttempt(task, round)
  const outputFile = contractDraftPath(runDir)
  const taskText = plannerTaskText({
    runDir, parsed, task: stamped, checkoutRoot, outputFile,
  })
  const sidecar = await writePlannerPrompt(outputFile, taskText)
  const manifestPath = plannerManifestPath(runDir)
  await writeJsonAtomic(manifestPath, buildPlannerManifest({
    runDir, taskText, outputFile, round,
  }))
  await recordPlannerDispatch({
    runDir, runId, attempt, round, outputFile, manifestPath,
    promptWritten: sidecar.written, promptReason: sidecar.reason,
  })
  const paused = await pauseStage({
    runDir, runId, stage: STAGE, task: stamped, attempt, manifestPath,
  })
  await save(paused.task)
  return { task: paused.task, spawn: { manifestPath } }
}
