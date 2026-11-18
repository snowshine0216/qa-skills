#!/usr/bin/env node
// CLI boundary for automation-review: parse the verb, call the command, print one JSON line.
// Exit codes: 0 ok · 1 usage / validation · 2 environment (network, lock).
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { runCommand } from './lib/cli/runCommand.mjs'
import { RUN_USAGE } from './lib/cli/args.mjs'
import { knownCommand } from './lib/cli/known.mjs'
import { KNOWN_USAGE } from './lib/cli/knownArgs.mjs'

export const API_VERSION = 'automation-review/v1'

const USAGE = `${RUN_USAGE} | ${KNOWN_USAGE} | run.sh --help`

const print = (body, write) => {
  write(`${JSON.stringify({ apiVersion: API_VERSION, ...body })}\n`)
  return body.exitCode
}

const COMMANDS = Object.freeze({
  '--help': async () => ({ exitCode: 0, usage: USAGE }),
  '-h': async () => ({ exitCode: 0, usage: USAGE }),
  run: (args, deps) => runCommand(args, deps),
  known: (args, deps) => knownCommand(args, deps),
})

export const main = async (argv, deps = {}, write = (s) => process.stdout.write(s)) => {
  const [verb, ...rest] = argv
  const command = COMMANDS[verb]
  if (!command) return print({ exitCode: 1, error: 'UNKNOWN_COMMAND', usage: USAGE }, write)
  try {
    return print(await command(rest, deps), write)
  } catch (error) {
    return print({ exitCode: 2, error: 'ENVIRONMENT', message: error.message }, write)
  }
}

if (isMainModule(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2))
}
