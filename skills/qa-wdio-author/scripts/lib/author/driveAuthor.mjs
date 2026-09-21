import { readFile } from 'node:fs/promises'
import { readJson } from '../../../../../lib/json-io.mjs'
import { contractPath } from '../contract/paths.mjs'
import { ensureStageOpen, finishStage, pauseStage } from '../pipeline/stageLifecycle.mjs'
import {
  recordLlmCompletion,
  recordLlmDispatch,
  recordPromptSidecar,
} from '../trace/llmTrace.mjs'
import { authorManifestPath, authorReceiptPath } from './artifactPaths.mjs'
import { confirmAuthor } from './confirmAuthor.mjs'
import { writeAuthorManifest } from './writeAuthorManifest.mjs'
import { recordGate } from '../trace/stageEvidence.mjs'

const STAGE = 'author'
const AGENT_ID = 'author-wdio'
const AGENT_NAME = 'implementer'

async function readIfPresent(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

async function closeAuthor({ runDir, runId, task, save, attempt }) {
  const finished = await finishStage({
    runDir, runId, stage: STAGE, task, attempt,
  })
  await save(finished.task)
  return { task: finished.task }
}

async function completeAuthorCall({ runDir, runId, attempt }) {
  const outputFile = authorReceiptPath(runDir)
  const output = await readIfPresent(outputFile)
  await recordLlmCompletion(runDir, {
    runId,
    stage: STAGE,
    attempt,
    agentId: AGENT_ID,
    agentName: AGENT_NAME,
    outputFile,
    manifestPath: authorManifestPath(runDir),
    output,
    lifecycle: output === null ? 'failed' : 'completed',
  })
}

async function spawnAuthor({ runDir, runId, task, save, attempt, worktreePath }) {
  const contract = await readJson(contractPath(runDir), null)
  const written = await writeAuthorManifest({
    worktreePath,
    runDir,
    feature: task.feature,
    contract,
    qaPlanPath: task.qa_plan,
  })
  const outputFile = authorReceiptPath(runDir)
  await recordPromptSidecar(runDir, {
    runId,
    stage: STAGE,
    attempt,
    outputFile,
    written: written.promptWritten,
    reason: written.promptReason,
  })
  await recordLlmDispatch(runDir, {
    runId,
    stage: STAGE,
    attempt,
    agentId: AGENT_ID,
    agentName: AGENT_NAME,
    outputFile,
    manifestPath: written.path,
    promptWritten: written.promptWritten,
  })
  const paused = await pauseStage({
    runDir, runId, stage: STAGE, task, attempt, manifestPath: written.path,
  })
  await save(paused.task)
  return { task: paused.task, spawn: { manifestPath: written.path } }
}

export async function driveAuthor({ runDir, runId, task, save, env, policyFn }) {
  if (task.stages?.author?.status === 'completed') return { task }
  const opened = await ensureStageOpen({ runDir, runId, stage: STAGE, task })
  const confirmed = await confirmAuthor({ runDir, env, task: opened.task, policyFn })
  if (!confirmed.receiptMissing) {
    await completeAuthorCall({ runDir, runId, attempt: opened.attempt })
    await recordGate({
      runDir,
      runId,
      stage: STAGE,
      attempt: opened.attempt,
      gate: 'author_completion',
      verdict: confirmed.evaluation.ok ? 'pass' : 'fail',
      violations: confirmed.evaluation.errors,
    })
  }
  if (confirmed.evaluation.ok) {
    return closeAuthor({
      runDir, runId, task: opened.task, save, attempt: opened.attempt,
    })
  }
  const helperFailed = listed(confirmed.helperErrors).length > 0
  const authorizationFailed = listed(confirmed.authorizationErrors).length > 0
  if (confirmed.receiptMissing && !helperFailed && !authorizationFailed) {
    return spawnAuthor({
      runDir, runId, task: opened.task, save, attempt: opened.attempt,
      worktreePath: confirmed.worktreePath,
    })
  }
  await save(opened.task)
  return { task: opened.task, fail: { stderr: confirmed.evaluation.errors.join('\n') } }
}

function listed(value) {
  return Array.isArray(value) ? value : []
}
