import { readJson } from '../../../../../lib/json-io.mjs'
import { applyFirstWins } from '../cli/firstWins.mjs'
import { confirmBind } from '../bind/confirmBind.mjs'
import { persistBindMap } from '../bind/persistBindMap.mjs'
import { closeNotApplicableBind, NOT_APPLICABLE } from '../bind/closeNotApplicable.mjs'
import { deriveBindRequirements, writeBindRequirements } from '../bind/bindRequirements.mjs'
import { confirmInputs } from '../inputs/confirmInputs.mjs'
import { formatInputsHalt } from '../halt/inputsHalt.mjs'
import { bindHaltMarkdown, formatBindHalt } from '../halt/bindHalt.mjs'
import { formatPlanHalt, planHaltMarkdown } from '../halt/planHalt.mjs'
import { writeBindHalt, writeInputsHalt, writePlanHalt } from '../halt/writeHalt.mjs'
import { requiredWdioFilesPresent } from '../author/confirmAuthor.mjs'
import { ensureWorktree } from '../author/ensureWorktree.mjs'
import { writeAuthorManifest } from '../author/writeAuthorManifest.mjs'
import { confirmPlan } from '../plan/confirmPlan.mjs'
import { contractPath } from '../contract/paths.mjs'
import {
  beginStage, completeStageIfNeeded, ensureStageOpen, finishStage, haltStage, pauseStage,
} from './stageLifecycle.mjs'

const BIND = 'bind'
const PLAN = 'plan'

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

async function persistValidBind({ runDir, runId, task, confirmed, save, requirements }) {
  const stamped = applyFirstWins(task, { bind_map: confirmed.sourcePath })
  await save(stamped)
  await persistBindMap({
    runDir,
    sourcePath: confirmed.sourcePath,
    sourceText: confirmed.sourceText,
    requirements,
  })
  const finished = await completeStageIfNeeded({
    runDir, runId, stage: BIND, task: stamped,
  })
  await save(finished.task)
  return { task: finished.task }
}

async function haltBindUnconfirmed({
  runDir, runId, parsed, task, save, errors, requirements,
}) {
  const haltText = formatBindHalt({
    feature: parsed.feature,
    runId,
    bindMap: parsed.bindMap,
    errors,
  })
  const halted = await haltOpen({
    runDir, runId, stage: BIND, task, haltText,
    write: () => writeBindHalt(runDir, bindHaltMarkdown(haltText, { requirements })),
  })
  await save(halted.task)
  return { task: halted.task, halt: halted.haltText }
}

export async function driveBind({ runDir, runId, parsed, task, save }) {
  const contract = await readJson(contractPath(runDir), null)
  if (contract == null) throw new Error('automation contract is required')
  const { requirements } = deriveBindRequirements(contract)
  await writeBindRequirements(runDir, requirements)
  const confirmed = await confirmBind({
    task, bindMap: parsed.bindMap, runDir, requirements,
  })
  if (confirmed.status === NOT_APPLICABLE) {
    return closeNotApplicableBind({ runDir, runId, task, save })
  }
  if (confirmed.status === 'complete') {
    const finished = await completeStageIfNeeded({ runDir, runId, stage: BIND, task })
    await save(finished.task)
    return { task: finished.task }
  }
  if (confirmed.status === 'valid') {
    return persistValidBind({ runDir, runId, task, confirmed, save, requirements })
  }
  return haltBindUnconfirmed({
    runDir, runId, parsed, task, save,
    errors: confirmed.errors,
    requirements,
  })
}

function isPlanSuccess(status) {
  return status === 'approved' || status === 'frozen'
}

export async function drivePlan({ runDir, runId, parsed, task, save }) {
  const confirmed = await confirmPlan({ runDir, parsed, task })
  if (isPlanSuccess(confirmed.status)) {
    const finished = await completeStageIfNeeded({
      runDir, runId, stage: PLAN, task: confirmed.task,
    })
    await save(finished.task)
    return { task: finished.task }
  }
  const haltText = formatPlanHalt({
    feature: parsed.feature,
    runId,
    digest: confirmed.digest,
    failures: confirmed.errors,
  })
  const halted = await haltOpen({
    runDir, runId, stage: PLAN, task: confirmed.task, haltText,
    write: () => writePlanHalt(runDir, planHaltMarkdown({
      structuredHalt: haltText,
      planMarkdown: confirmed.planMarkdown || '',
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
  const { worktreePath } = ensureWorktree({ env })
  if (await requiredWdioFilesPresent(worktreePath)) {
    return closeAuthor({ runDir, runId, task, save })
  }
  return spawnAuthor({ runDir, runId, task, save, worktreePath })
}
