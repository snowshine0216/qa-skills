import { readJson } from '../../../../../lib/json-io.mjs'
import { contractPath } from '../contract/paths.mjs'
import { ensureStageOpen, finishStage, pauseStage } from '../pipeline/stageLifecycle.mjs'
import { confirmAuthor } from './confirmAuthor.mjs'
import { writeAuthorManifest } from './writeAuthorManifest.mjs'

async function closeAuthor({ runDir, runId, task, save, attempt }) {
  const finished = await finishStage({
    runDir, runId, stage: 'author', task, attempt,
  })
  await save(finished.task)
  return { task: finished.task }
}

async function spawnAuthor({ runDir, runId, task, save, attempt, worktreePath }) {
  const contract = await readJson(contractPath(runDir), null)
  const { path } = await writeAuthorManifest({
    worktreePath,
    runDir,
    feature: task.feature,
    contract,
    qaPlanPath: task.qa_plan,
  })
  const paused = await pauseStage({
    runDir, runId, stage: 'author', task, attempt, manifestPath: path,
  })
  await save(paused.task)
  return { task: paused.task, spawn: { manifestPath: path } }
}

export async function driveAuthor({ runDir, runId, task, save, env }) {
  if (task.stages?.author?.status === 'completed') return { task }
  const opened = await ensureStageOpen({ runDir, runId, stage: 'author', task })
  const confirmed = await confirmAuthor({ runDir, env })
  if (confirmed.evaluation.ok) {
    return closeAuthor({
      runDir, runId, task: opened.task, save, attempt: opened.attempt,
    })
  }
  if (confirmed.receiptMissing) {
    return spawnAuthor({
      runDir, runId, task: opened.task, save, attempt: opened.attempt,
      worktreePath: confirmed.worktreePath,
    })
  }
  await save(opened.task)
  return { task: opened.task, fail: { stderr: confirmed.evaluation.errors.join('\n') } }
}
