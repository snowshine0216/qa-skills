#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs'
import { aggregateCohort, writeFinalReport } from './lib/aggregation.mjs'
import { completeAction, dispatchNext } from './lib/armExecution.mjs'
import { completeEvaluation, prepareEvaluation } from './lib/evaluationExecution.mjs'
import { prepareExperiment, verifyFixtures } from './lib/preparation.mjs'
import { initializePreparedRun, json, recordRunFailure } from './lib/runContext.mjs'
import { verifyRun } from './lib/verification.mjs'

function parseArgs(argv) {
  const [command, ...rest] = argv
  const options = { command }
  for (let index = 0; index < rest.length; index += 1) {
    const name = rest[index]
    if (!name.startsWith('--')) throw new Error(`unexpected argument: ${name}`)
    const key = name.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase())
    const value = rest[index + 1]
    if (!value || value.startsWith('--')) throw new Error(`missing value for ${name}`)
    options[key] = value
    index += 1
  }
  return options
}

const listOption = (value) => String(value ?? '').split(',').map((entry) => entry.trim()).filter(Boolean)
const runtimeUsage = async (path) => path ? JSON.parse(await readFile(path, 'utf8')) : undefined

export async function runCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (options.command === 'verify-fixtures') {
    const result = await verifyFixtures()
    io.log(json(result).trim())
    return result.ok ? 0 : 1
  }
  if (options.command === 'prepare') {
    const outputRoot = options.outputRoot ?? join(resolveMainRepoRoot(), 'output')
    const manifest = await prepareExperiment({
      outputRoot, profileId: options.profile ?? 'static-s4', trialId: options.trialId ?? 's4-pilot-1',
      profileRevision: Number(options.profileRevision ?? 1), cohortGeneration: Number(options.cohortGeneration ?? 1),
    })
    await initializePreparedRun(manifest)
    io.log(json(manifest).trim())
    return 0
  }
  if (options.command === 'next') {
    const result = await dispatchNext(options.runDir)
    io.log(result.manifest_path ? `SPAWN_MANIFEST: ${join(options.runDir, result.manifest_path)}` : json(result).trim())
    return 0
  }
  if (options.command === 'complete') {
    const result = await completeAction(options.runDir, options.responsibility ?? options.action, { runtimeUsage: await runtimeUsage(options.usagePath) })
    io.log(json(result).trim())
    return 0
  }
  if (options.command === 'prepare-evaluation') {
    const result = await prepareEvaluation(options.runDir, options.evaluator, { seed: options.seed })
    io.log(`SPAWN_MANIFEST: ${join(options.runDir, result.manifest_path)}`)
    return 0
  }
  if (options.command === 'complete-evaluation') {
    const result = await completeEvaluation(options.runDir, options.evaluator, { runtimeUsage: await runtimeUsage(options.usagePath) })
    io.log(json(result).trim())
    return 0
  }
  if (options.command === 'verify') {
    const result = await verifyRun(options.runDir)
    io.log(json(result).trim())
    return result.contract_ok ? 0 : 1
  }
  if (options.command === 'aggregate') {
    const result = await aggregateCohort({ runDirs: listOption(options.runDirs), outputDir: options.outputDir })
    io.log(json(result).trim())
    return result.exit_gate.verdict === 'halt' ? 1 : 0
  }
  if (options.command === 'final-report') {
    const result = await writeFinalReport({ outputDir: options.outputDir, cohortSummaryPaths: listOption(options.cohortSummaries) })
    io.log(json(result).trim())
    return 0
  }
  throw new Error('usage: run.mjs <verify-fixtures|prepare|next|complete|verify|prepare-evaluation|complete-evaluation|aggregate|final-report> [options]')
}

if (isMainModule(import.meta.url)) {
  runCli().then((code) => { process.exitCode = code }).catch((error) => {
    const args = process.argv.slice(2)
    const index = args.indexOf('--run-dir')
    const runDir = index >= 0 ? args[index + 1] : null
    const finalize = runDir ? recordRunFailure(runDir, error).catch(() => {}) : Promise.resolve()
    finalize.finally(() => { console.error(error.message); process.exitCode = 1 })
  })
}
