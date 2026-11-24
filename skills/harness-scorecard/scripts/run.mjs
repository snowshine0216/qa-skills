#!/usr/bin/env node
// CLI boundary for harness-scorecard: parse argv, call the core, print one JSON object.
// Exit codes: 0 ok · 1 usage / validation · 2 environment.
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { resolveDataPaths } from '../../../lib/scorecard-ledger/paths.mjs'
import { correctionsCommand } from './lib/cli/correctionsCommand.mjs'
import { statusCommand } from './lib/cli/statusCommand.mjs'
import { readCommand } from './lib/cli/readCommand.mjs'
import { collectCommand } from './lib/collector/collect.mjs'
import { serveCommand } from './lib/cli/serveCommand.mjs'
import { scheduleCommand } from './lib/cli/scheduleCommand.mjs'
import { escapeCodesCommand } from './lib/cli/escapeCodesCommand.mjs'
import { deliveryReleaseCommand } from './lib/cli/deliveryReleaseCommand.mjs'

const API_VERSION = 'harness-scorecard/v1'

// A command that writes a spawn manifest returns spawnManifest; the line after the JSON hands it
// to the orchestrator, which dispatches it.
const print = (body) => {
  process.stdout.write(`${JSON.stringify({ apiVersion: API_VERSION, ...body })}\n`)
  if (body.spawnManifest) process.stdout.write(`SPAWN_MANIFEST: ${body.spawnManifest}\n`)
  return body.exitCode
}

const COMMANDS = {
  '--self-test': async () => ({ exitCode: 0, selfTest: 'ok' }),
  status: async (args) => statusCommand(resolveDataPaths(), args),
  corrections: async (args) => correctionsCommand(resolveDataPaths(), args),
  read: async (args) => readCommand(args, resolveDataPaths()),
  collect: async (args) => collectCommand(resolveDataPaths(), args),
  serve: async (args) => serveCommand(resolveDataPaths(), args),
  schedule: async (args) => scheduleCommand(resolveDataPaths(), args),
  'escape-codes': async (args) => escapeCodesCommand(resolveDataPaths(), args),
  'delivery-release': async (args) => deliveryReleaseCommand(resolveDataPaths(), args),
}

export const main = async (argv) => {
  const [verb] = argv
  const command = COMMANDS[verb]
  if (!command) return print({ exitCode: 1, error: 'UNKNOWN_COMMAND', usage: `run.sh <${Object.keys(COMMANDS).join('|')}>` })
  try {
    return print(await command(argv.slice(1)))
  } catch (error) {
    return print({ exitCode: 2, error: 'ENVIRONMENT', message: error.message })
  }
}

if (isMainModule(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2))
}
