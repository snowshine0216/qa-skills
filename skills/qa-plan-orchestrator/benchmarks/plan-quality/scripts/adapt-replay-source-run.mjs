#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { createProductionOutputPolicy } from '../lib/campaign/productionOutputPolicy.mjs'
import { adaptReplaySourceRun } from '../lib/campaign/replayAdapter.mjs'

function parseArgs(argv) {
  const options = {}
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index]
    if (!name.startsWith('--')) throw new Error(`unexpected argument: ${name}`)
    options[name.slice(2)] = argv[++index]
  }
  return options
}

function resolveRepoRoot() {
  return execFileSync('git', ['-C', dirname(fileURLToPath(import.meta.url)), 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
  }).trim()
}

export async function runCli(argv = process.argv.slice(2), io = console) {
  const options = parseArgs(argv)
  if (!options.case) throw new Error('usage: adapt-replay-source-run.mjs --case <CASE>')
  const repoRoot = resolveRepoRoot()
  const policy = await createProductionOutputPolicy({ repoRoot, campaign: 'dynamic-template-v5-replay' })
  const receipt = await adaptReplaySourceRun({ caseId: options.case, repoRoot, outputRoot: policy.outputRoot })
  io.log(JSON.stringify(receipt, null, 2))
  return 0
}

if (isMainModule(import.meta.url)) {
  runCli().then((code) => { process.exitCode = code }).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
