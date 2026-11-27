#!/usr/bin/env node

import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'

import { parseCommand } from '../command-router.mjs'
import { gatewayLaunchEnv } from '../gateway/launch-env.mjs'
import { gatewayAnswers, waitForGateway } from '../gateway/probe.mjs'
import { runDesktop } from './commands/desktop.mjs'
import { runGateway } from './commands/gateway.mjs'
import { runGroups } from './commands/groups.mjs'
import { runRoutes } from './commands/routes.mjs'
import { runMagpie } from './commands/magpie.mjs'

const CLI_DIR = dirname(fileURLToPath(import.meta.url))
const RUN_CLI = join(CLI_DIR, 'run.mjs')
const SERVE_CLI = join(CLI_DIR, 'serve.mjs')

// Register a subcommand here once its cli/commands/<name>.mjs module exists.
const COMMANDS = Object.freeze({
  desktop: runDesktop,
  gateway: runGateway,
  groups: runGroups,
  routes: runRoutes,
  magpie: runMagpie,
})

async function ensureGateway({ processEnv, fetchImpl, spawnImpl, sleepImpl }) {
  if (await gatewayAnswers(fetchImpl)) return
  const child = spawnImpl(process.execPath, [SERVE_CLI], {
    detached: true,
    env: gatewayLaunchEnv(processEnv),
    stdio: 'ignore',
  })
  child.unref()
  await waitForGateway(fetchImpl, sleepImpl)
}

function childResult(child) {
  if (child.error) throw new Error('Magpie shortcut launch failed')
  return { status: child.status, signal: child.signal }
}

export async function runTui({
  args,
  processEnv = process.env,
  home = homedir(),
  fetchImpl = fetch,
  spawnImpl = spawn,
  spawnSyncImpl = spawnSync,
  sleepImpl = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
}) {
  const parsed = parseCommand(args, Object.keys(COMMANDS))
  if (parsed.kind === 'unavailable') throw new Error(`cc-magpie ${parsed.name} is not available yet`)
  if (parsed.kind === 'command') {
    return COMMANDS[parsed.name]({ args: parsed.args, processEnv, home, spawnSyncImpl, fetchImpl, spawnImpl, sleepImpl })
  }

  await ensureGateway({ processEnv, fetchImpl, spawnImpl, sleepImpl })
  return childResult(
    spawnSyncImpl(
      process.execPath,
      [RUN_CLI, '--session', '--', ...parsed.claudeArgs],
      { env: processEnv, stdio: 'inherit' },
    ),
  )
}

function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isMain()) {
  runTui({ args: process.argv.slice(2) })
    .then(({ status, signal }) => {
      if (signal) process.kill(process.pid, signal)
      else process.exitCode = status ?? 1
    })
    .catch((error) => {
      process.stderr.write(`${error.message}\n`)
      process.exitCode = 2
    })
}
