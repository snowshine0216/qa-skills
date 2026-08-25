import { applyFirstWins } from '../cli/firstWins.mjs'
import { confirmBind } from '../bind/confirmBind.mjs'
import { persistBindMap } from '../bind/persistBindMap.mjs'
import { confirmInputs } from '../inputs/confirmInputs.mjs'
import { formatInputsHalt } from '../halt/inputsHalt.mjs'
import { bindHaltMarkdown, formatBindHalt } from '../halt/bindHalt.mjs'
import { formatPlanHalt, planHaltMarkdown } from '../halt/planHalt.mjs'
import { writeBindHalt, writeInputsHalt, writePlanHalt } from '../halt/writeHalt.mjs'
import { confirmAuthor } from '../author/confirmAuthor.mjs'
import { writeAuthorManifest } from '../author/writeAuthorManifest.mjs'
import { confirmPlan } from '../plan/confirmPlan.mjs'
import {
  beginStage, completeStageIfNeeded, ensureStageOpen, finishStage, haltStage, pauseStage,
} from './stageLifecycle.mjs'

export async function haltOpen({ runDir, runId, stage, task, haltText, write }) {
  const begun = await beginStage({ runDir, runId, stage, task })
  const halted = await haltStage({
    runDir, runId, stage, task: begun.task, reason: haltText, attempt: begun.attempt,
  })
  await write()
  return { task: halted.task, haltText }
}

export async function driveInputs({ runDir, runId, mainRoot, parsed, task, save }) {
  const confirmed = await confirmInputs({
    task, parsed, mainRoot, feature: parsed.feature,
  })
  await save(confirmed.task)
  if (confirmed.missing.length === 0) {
    const finished = await completeStageIfNeeded({
      runDir, runId, stage: 'inputs', task: confirmed.task,
    })
    await save(finished.task)
    return { task: finished.task }
  }
  const haltText = formatInputsHalt({
    feature: parsed.feature,
    runId,
    missing: confirmed.missing,
    qaPlan: confirmed.task.qa_plan || parsed.qaPlan,
    automationUser: confirmed.task.automation_user || parsed.automationUser,
    ineligibleUser: confirmed.task.ineligible_user || parsed.ineligibleUser,
    requireIneligibleUser: confirmed.requireIneligibleUser,
    qaPlanHint: confirmed.qaPlanHint,
  })
  const halted = await haltOpen({
    runDir, runId, stage: 'inputs', task: confirmed.task, haltText,
    write: () => writeInputsHalt(runDir, haltText),
  })
  await save(halted.task)
  return { task: halted.task, halt: halted.haltText }
}

async function persistValidBind({ runDir, runId, task, confirmed, save }) {
  const stamped = applyFirstWins(task, { bind_map: confirmed.sourcePath })
  await save(stamped)
  await persistBindMap({
    runDir,
    sourcePath: confirmed.sourcePath,
    sourceText: confirmed.sourceText,
  })
  const finished = await completeStageIfNeeded({
    runDir, runId, stage: 'bind', task: stamped,
  })
  await save(finished.task)
  return { task: finished.task }
}

export async function driveBind({ runDir, runId, parsed, task, save }) {
  const confirmed = await confirmBind({ task, bindMap: parsed.bindMap, runDir })
  if (confirmed.status === 'complete') {
    const finished = await completeStageIfNeeded({ runDir, runId, stage: 'bind', task })
    await save(finished.task)
    return { task: finished.task }
  }
  if (confirmed.status === 'valid') {
    return persistValidBind({ runDir, runId, task, confirmed, save })
  }
  const haltText = formatBindHalt({
    feature: parsed.feature,
    runId,
    bindMap: parsed.bindMap,
    errors: confirmed.errors,
  })
  const halted = await haltOpen({
    runDir, runId, stage: 'bind', task, haltText,
    write: () => writeBindHalt(runDir, bindHaltMarkdown(haltText)),
  })
  await save(halted.task)
  return { task: halted.task, halt: halted.haltText }
}

export async function drivePlan({ runDir, runId, parsed, task, save }) {
  const confirmed = await confirmPlan({ runDir, parsed, task })
  if (confirmed.status !== 'halt') {
    const finished = await completeStageIfNeeded({
      runDir, runId, stage: 'plan', task: confirmed.task,
    })
    await save(finished.task)
    return { task: finished.task }
  }
  const haltText = formatPlanHalt({
    feature: parsed.feature,
    runId,
    digest: confirmed.digest,
  })
  const halted = await haltOpen({
    runDir, runId, stage: 'plan', task: confirmed.task, haltText,
    write: () => writePlanHalt(runDir, planHaltMarkdown({
      structuredHalt: haltText,
      planMarkdown: confirmed.planMarkdown,
    })),
  })
  await save(halted.task)
  return { task: halted.task, halt: halted.haltText }
}

async function closeAuthor({ runDir, runId, task, save }) {
  const opened = await ensureStageOpen({ runDir, runId, stage: 'author', task })
  const finished = await finishStage({
    runDir, runId, stage: 'author', task: opened.task, attempt: opened.attempt,
  })
  await save(finished.task)
  return { task: finished.task }
}

async function spawnAuthor({ runDir, runId, task, save, worktreePath }) {
  const opened = await ensureStageOpen({ runDir, runId, stage: 'author', task })
  const { path } = await writeAuthorManifest({ worktreePath, runDir })
  const paused = await pauseStage({
    runDir, runId, stage: 'author', task: opened.task,
    attempt: opened.attempt, manifestPath: path,
  })
  await save(paused.task)
  return { task: paused.task, spawn: { manifestPath: path } }
}

export async function driveAuthor({ runDir, runId, parsed, task, save, env }) {
  if (task.stages?.author?.status === 'completed') return { task }
  const confirmed = await confirmAuthor({ runDir, task, env })
  if (confirmed.requiredPresent) return closeAuthor({ runDir, runId, task, save })
  return spawnAuthor({
    runDir, runId, task, save, worktreePath: confirmed.worktreePath,
  })
}
