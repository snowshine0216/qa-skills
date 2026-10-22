#!/usr/bin/env node
import { commitEditedPlan, prepareEditedPlan } from './lib/edited-plan/runner.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

function parseArgs(argv) {
  const [command, runDir, ...rest] = argv
  const options = { command, runDir }
  for (let index = 0; index < rest.length; index += 2) {
    const key = rest[index]
    const value = rest[index + 1]
    if (!key?.startsWith('--') || value === undefined) throw new Error(`Invalid option: ${key ?? '(missing)'}`)
    const name = key.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
    options[name] = value
  }
  return options
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv)
  if (!options.runDir || !options.shard || !['prepare', 'commit'].includes(options.command)) {
    throw new Error('Usage: runEditedPlan.mjs <prepare|commit> <runDir> --shard <name.md> [--scenario <id>] [--session <name>] [--credentials-file <path>] [--session-owner-dir <checkout>]')
  }
  if (options.command === 'commit') {
    const result = await commitEditedPlan(options)
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
    return
  }
  const result = await prepareEditedPlan(options)
  if (result.state === 'dispatch') process.stdout.write(`SPAWN_MANIFEST: ${result.manifestPath}\n`)
  else process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => {
    const message = error.message.includes('EXECUTION_FINDINGS_CAPTURE_PAUSED')
      ? 'EXECUTION_FINDINGS_CAPTURE_PAUSED: pause the affected edited-plan executor; restore writable execution findings storage, retry the preserved observation, then prepare or commit again.'
      : error.message
    process.stderr.write(`${message}\n`)
    process.exitCode = 1
  })
}
