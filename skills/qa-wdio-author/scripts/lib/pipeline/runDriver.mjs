import { basename } from 'node:path'
import { resolveRunDir, RunResolutionError } from '../../../../../lib/run-trace/resolveRunDir.mjs'
import { loadAuthorConfig } from '../cli/loadConfig.mjs'
import { UsageError, parseArgs } from '../cli/parseArgs.mjs'
import { assertPlanFlags } from '../cli/planFeedbackGuard.mjs'
import { captureOperatorRequest } from './operatorRequestCapture.mjs'
import { WorktreeError } from '../author/ensureWorktree.mjs'
import { CiError } from '../ci/ciError.mjs'
import { LocalRunError } from '../local-run/localRunError.mjs'
import { driveLocalRun } from '../local-run/driveLocalRun.mjs'
import { drivePr } from '../pr/drivePr.mjs'
import { PrError } from '../pr/prError.mjs'
import { driveAfterPr } from './driveAfterPr.mjs'
import { driveAnalyze } from '../analyze/driveAnalyze.mjs'
import { driveAuthor, driveBind, driveInputs, drivePlan } from './driveStages.mjs'
import { beginStage, finishStage } from './stageLifecycle.mjs'
import { PROFILE_GENERIC_V2 } from './stagePipeline.mjs'
import { defaultRun, defaultTask, loadState, saveState, stampRunStart } from './runState.mjs'
import { nextAfterAuthor } from './nextAfterAuthor.mjs'
import { recordAnswerEffort, warnLine, writeRunRecord } from './runMetrics.mjs'
import { fail, haltResult, spawnResult } from './runResult.mjs'
import { linkSuccessorRun, prepareSupersede, successorProvenance } from './supersedeRun.mjs'

const SKILL = 'qa-wdio-author'
const RESOLUTION_EXIT = 3
const identityFor = (runId) => ({ runId, profile: PROFILE_GENERIC_V2 })

function withRequestText(parsed, run) {
  return { ...parsed, contractSchemaVersion: run?.contract_schema_version,
    requestText: run?.operator_request?.text || parsed.requestText || '' }
}

const usageOrThrow = (error) => {
  if (error instanceof UsageError) return fail(error.code, error.message)
  throw error
}

function parseCli(argv, config) {
  try { return { parsed: parseArgs(argv, config) } }
  catch (error) { return { fail: usageOrThrow(error) } }
}

function resolveDir(parsed, env) {
  try {
    return {
      resolved: resolveRunDir({
        skill: SKILL,
        feature: parsed.feature,
        resume: parsed.resume,
        runId: parsed.runId,
        overrideEnvVar: 'QA_WDIO_RUN_DIR',
        env,
      }),
    }
  } catch (error) {
    if (error instanceof RunResolutionError) return { fail: fail(RESOLUTION_EXIT, error.message) }
    throw error
  }
}

function guardApprove(parsed, task) {
  try {
    assertPlanFlags(parsed, task)
    return null
  } catch (error) {
    return usageOrThrow(error)
  }
}

// A resume passes the plan guards, then records the owner's --human-minutes for the stop it answers.
function guardResume({ parsed, task, runDir, runId }) {
  const blocked = guardApprove(parsed, task)
  if (blocked) return blocked
  const problem = recordAnswerEffort({ runDir, runId, parsed, task })
  return problem ? usageOrThrow(new UsageError(problem)) : null
}

async function mintState(resolved, parsed, argv, superseded) {
  const runId = resolved.runId || basename(resolved.runDir)
  const identity = identityFor(runId)
  const task = defaultTask(parsed.feature, parsed, identity)
  const minted = stampRunStart(defaultRun(parsed.feature, { ...identity, qaRun: parsed.qaRun }), {
    mainRoot: resolved.mainRoot,
    argv,
  })
  const withProv = superseded
    ? { ...minted, provenance: successorProvenance({
      supersededRunId: superseded.id,
      timestamp: superseded.timestamp,
      reason: superseded.reason,
    }) }
    : minted
  const captured = await captureOperatorRequest(withProv, parsed.requestFile)
  await saveState(resolved.runDir, { task, run: captured })
  if (superseded) await linkSuccessorRun({ runDir: superseded.runDir, successorRunId: runId })
  return { task, run: captured }
}

async function runInit(runDir, runId, task) {
  if (task.stages?.init?.status === 'completed') return task
  const begun = await beginStage({ runDir, runId, stage: 'init', task })
  const finished = await finishStage({
    runDir, runId, stage: 'init', task: begun.task, attempt: begun.attempt,
  })
  return finished.task
}

async function loadOrMint(resolved, parsed, argv, superseded) {
  if (resolved.action === 'mint') return mintState(resolved, parsed, argv, superseded)
  const runId = resolved.runId || basename(resolved.runDir)
  const loaded = await loadState(resolved.runDir)
  return {
    task: loaded.task || defaultTask(parsed.feature, parsed, identityFor(runId)),
    run: loaded.run || stampRunStart(
      defaultRun(parsed.feature, { ...identityFor(runId), qaRun: parsed.qaRun }),
      { mainRoot: resolved.mainRoot, argv },
    ),
  }
}

async function driveResolved(resolved, parsed, argv, env, superseded, stamp) {
  const runId = resolved.runId || basename(resolved.runDir)
  const { runDir, mainRoot } = resolved
  const loaded = await loadOrMint(resolved, parsed, argv, superseded)
  stamp(runDir, 'start')
  const blocked = resolved.action === 'mint' ? null : guardResume({ parsed, task: loaded.task, runDir, runId })
  if (blocked) return blocked
  const started = await runInit(runDir, runId, loaded.task)
  await saveState(runDir, { task: started, run: loaded.run })
  const save = (task) => saveState(runDir, { task, run: loaded.run })
  const parsedWithText = withRequestText(parsed, loaded.run)
  try {
    return await driveFromInputs({
      runDir, runId, mainRoot, parsed: parsedWithText, task: started, save, env, run: loaded.run,
    })
  } catch (error) {
    if (error instanceof WorktreeError || error instanceof LocalRunError
      || error instanceof PrError || error instanceof CiError) {
      return fail(RESOLUTION_EXIT, error.message)
    }
    return usageOrThrow(error)
  }
}

async function driveFromInputs({ runDir, runId, mainRoot, parsed, task, save, env, run }) {
  const inputs = await driveInputs({ runDir, runId, mainRoot, parsed, task, save })
  if (inputs.halt) return haltResult({ runDir, runId, haltText: inputs.halt })
  const analyze = await driveAnalyze({
    runDir, runId, parsed, task: inputs.task, save,
    checkoutRoot: env.WEB_DOSSIER_ROOT || env.QA_WDIO_WORKTREE || '',
  })
  if (analyze.spawn) return spawnResult({ runDir, runId, manifestPath: analyze.spawn.manifestPath })
  if (analyze.halt) return haltResult({ runDir, runId, haltText: analyze.halt })
  const plan = await drivePlan({ runDir, runId, parsed, task: analyze.task, save })
  if (plan.halt) return haltResult({ runDir, runId, haltText: plan.halt })
  const bind = await driveBind({ runDir, runId, parsed, task: plan.task, save })
  if (bind.halt) return haltResult({ runDir, runId, haltText: bind.halt })
  const author = await driveAuthor({ runDir, runId, parsed, task: bind.task, save, env })
  return afterAuthor({ author, runDir, runId, parsed, save, env, run, mainRoot })
}

async function afterAuthor({ author, runDir, runId, parsed, save, env, run, mainRoot }) {
  const next = nextAfterAuthor(author)
  if (next.action === 'spawn') return spawnResult({ runDir, runId, manifestPath: next.manifestPath })
  if (next.action === 'fail') return fail(RESOLUTION_EXIT, next.stderr)
  const localRun = await driveLocalRun({ runDir, runId, task: author.task, save, env })
  if (localRun.fail) return fail(RESOLUTION_EXIT, localRun.fail.stderr)
  const pr = await drivePr({ runDir, runId, task: localRun.task, save, env })
  if (pr.fail) return fail(RESOLUTION_EXIT, pr.fail.stderr)
  const tail = await driveAfterPr({
    runDir, runId, parsed, task: pr.task, save, env, run, mainRoot,
  })
  if (tail.halt) return haltResult({ runDir, runId, haltText: tail.halt })
  if (tail.fail) return fail(RESOLUTION_EXIT, tail.fail.stderr)
  const stderr = tail.durableSkipped ? `DURABLE_RECORD_SKIPPED: ${tail.durableSkipped}` : ''
  return { exitCode: 0, stdout: '', stderr, haltText: '', runDir, runId }
}

export async function runSkill({ argv = [], env = process.env, stamp = () => {}, warn = warnLine } = {}) {
  let config
  try { config = loadAuthorConfig() }
  catch (error) { return fail(1, error.message) }
  const parsedResult = parseCli(argv, config)
  if (parsedResult.fail) return parsedResult.fail
  const { parsed } = parsedResult
  if ((parsed.approvePlan || parsed.planFeedback) && !parsed.resume) {
    const blocked = guardApprove(parsed, { stages: { plan: { status: 'pending' } } })
    if (blocked) return blocked
  }
  let superseded = null
  try { superseded = await prepareSupersede(parsed, env, SKILL) }
  catch (error) { return usageOrThrow(error) }
  const resolvedResult = resolveDir(parsed, env)
  if (resolvedResult.fail) return resolvedResult.fail
  const { resolved } = resolvedResult
  try { return await driveResolved(resolved, parsed, argv, env, superseded, stamp) }
  finally {
    stamp(resolved.runDir, 'end')
    await writeRunRecord({ runDir: resolved.runDir, env, warn })
  }
}
