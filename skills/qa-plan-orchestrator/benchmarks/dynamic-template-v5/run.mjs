#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs'
import { runDirFor } from '../../../../lib/run-trace/layout.mjs'
import { completeAction, dispatchNext } from './lib/armExecution.mjs'
import { compareCohort, compareToControl } from './lib/comparison.mjs'
import { prepareExperiment } from './lib/preparation.mjs'
import { FEATURE, SKILL, json, recordRunFailure, runIdFor } from './lib/runContext.mjs'
import { verifyExperiment } from './lib/verification.mjs'

function parseArgs(argv) {
  const [command, ...rest] = argv
  const options = { command }
  for (let index = 0; index < rest.length; index += 1) {
    const name = rest[index]
    if (!name.startsWith('--')) throw new Error(`unexpected argument: ${name}`)
    options[name.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase())] = rest[++index]
  }
  return options
}

async function runtimeUsage(path) {
  return path ? JSON.parse(await readFile(path, 'utf8')) : undefined
}

const resolvedRunDir = (options, mainRoot) => options.runDir || runDirFor(
  mainRoot,
  SKILL,
  options.feature || FEATURE,
  runIdFor(options.trialId || 'v5-pilot-1'),
)

export async function runCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  const mainRoot = options.mainRoot || resolveMainRepoRoot()
  if (options.command === 'prepare') {
    const result = await prepareExperiment({
      mainRoot,
      sourceRunDir: options.sourceRunDir,
      trialId: options.trialId || 'v5-pilot-1',
      expectedSourceSha: options.expectedSourceSha,
      expectedTemplateSha: options.expectedTemplateSha,
      featureId: options.feature || FEATURE,
    })
    io.log(json(result).trim())
    return 0
  }
  if (options.command === 'next') {
    const result = await dispatchNext(resolvedRunDir(options, mainRoot))
    io.log(result.manifest_path ? `SPAWN_MANIFEST: ${result.manifest_path}` : json(result).trim())
    return 0
  }
  if (options.command === 'complete') {
    io.log(json(await completeAction(resolvedRunDir(options, mainRoot), options.action, { runtimeUsage: await runtimeUsage(options.usagePath) })).trim())
    return 0
  }
  if (options.command === 'verify') {
    const result = await verifyExperiment({
      mainRoot,
      trialId: options.trialId || 'v5-pilot-1',
      expectedSourceSha: options.expectedSourceSha,
      expectedTemplateSha: options.expectedTemplateSha,
      featureId: options.feature || FEATURE,
    })
    io.log(json(result).trim())
    return result.ok ? 0 : 1
  }
  if (options.command === 'compare') {
    if (options.cohort) {
      const trialIds = options.cohort.split(',').map((trial) => trial.trim()).filter(Boolean)
      const result = await compareCohort({
        runDirs: trialIds.map((trialId) => resolvedRunDir({ trialId }, mainRoot)),
        expectedSourceSha: options.expectedSourceSha,
        expectedTemplateSha: options.expectedTemplateSha,
      })
      io.log(json(result).trim())
      return result.ok ? 0 : 1
    }
    const runDir = resolvedRunDir(options, mainRoot)
    const result = await compareToControl({
      runDir,
      candidatePlanPath: options.candidatePlanPath || join(runDir, 'qa_plan_final.md'),
      controlPlanPath: options.controlPlanPath || join(mainRoot, 'output/qa-plan-orchestrator/BCIN-8194/runs/ablation-v4-control-pilot-1/qa_plan_final.md'),
      verdictPath: options.verdictPath || join(runDir, 'semantic_verdicts.json'),
      gapComparisonPath: options.gapComparisonPath,
    })
    io.log(json(result).trim())
    return result.target_passed ? 0 : 1
  }
  throw new Error('usage: run.mjs <prepare|next|complete|verify|compare> [options]')
}

if (isMainModule(import.meta.url)) {
  runCli().then((code) => { process.exitCode = code }).catch((error) => {
    const args = process.argv.slice(2)
    const index = args.indexOf('--run-dir')
    const runDir = index >= 0 ? args[index + 1] : null
    const finalize = runDir ? recordRunFailure(runDir, error).catch(() => {}) : Promise.resolve()
    finalize.finally(() => {
      console.error(error.message)
      process.exitCode = 1
    })
  })
}
