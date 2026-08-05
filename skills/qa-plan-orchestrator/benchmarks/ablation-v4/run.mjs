#!/usr/bin/env node
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs'
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { completeAction, dispatchNext, scoreRun, writeExperimentComparison } from './lib/armExecution.mjs'
import { prepareExperiment } from './lib/preparation.mjs'
import { json, recordRunFailure } from './lib/runContext.mjs'
import { verifyExperiment } from './lib/verification.mjs'

export { prepareExperiment } from './lib/preparation.mjs'

function parseArgs(argv) {
  const [command, ...rest] = argv
  const options = { command }
  for (let i = 0; i < rest.length; i += 1) {
    const name = rest[i]
    if (!name.startsWith('--')) throw new Error(`unexpected argument: ${name}`)
    options[name.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase())] = rest[++i]
  }
  return options
}

export async function runCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (options.command === 'prepare') {
    const result = await prepareExperiment({
      mainRoot: options.mainRoot || resolveMainRepoRoot(),
      sourceRunDir: options.sourceRunDir,
      trialId: options.trialId || 'smoke-1',
    })
    io.log(json(result).trim())
    return 0
  }
  if (options.command === 'next') {
    const result = await dispatchNext(options.runDir)
    io.log(result.manifest_path ? `SPAWN_MANIFEST: ${result.manifest_path}` : json(result).trim())
    return 0
  }
  if (options.command === 'complete') {
    io.log(json(await completeAction(options.runDir, options.action)).trim())
    return 0
  }
  if (options.command === 'score') {
    io.log(json(await scoreRun(options.runDir, { goldenPath: options.goldenPath, coveragePath: options.coveragePath })).trim())
    return 0
  }
  if (options.command === 'compare') {
    io.log(json(await writeExperimentComparison(options.manifestPath)).trim())
    return 0
  }
  if (options.command === 'verify') {
    const result = await verifyExperiment({ mainRoot: options.mainRoot || resolveMainRepoRoot(), trialId: options.trialId || 'smoke-1' })
    io.log(json(result).trim())
    return result.ok ? 0 : 1
  }
  throw new Error('usage: run.mjs <prepare|next|complete|score|compare|verify> [options]')
}

if (isMainModule(import.meta.url)) {
  runCli().then((code) => { process.exitCode = code }).catch((error) => {
    const args = process.argv.slice(2)
    const runDirIndex = args.indexOf('--run-dir')
    const runDir = runDirIndex >= 0 ? args[runDirIndex + 1] : null
    const finalize = runDir ? recordRunFailure(runDir, error).catch(() => {}) : Promise.resolve()
    finalize.finally(() => {
      console.error(error.message)
      process.exitCode = 1
    })
  })
}
