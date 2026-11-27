#!/usr/bin/env node

import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'

import { parseCommand } from '../command-router.mjs'
import { runGroups } from './commands/groups.mjs'
import { runRoutes } from './commands/routes.mjs'
import { runMagpie } from './commands/magpie.mjs'

const CLI_DIR = dirname(fileURLToPath(import.meta.url))
const RUN_CLI = join(CLI_DIR, 'run.mjs')
const SERVE_CLI = join(CLI_DIR, 'serve.mjs')
const MODELS_URL = 'http://127.0.0.1:3445/v1/models'
const START_ATTEMPTS = 40

// Register a subcommand here once its cli/commands/<name>.mjs module exists.
const COMMANDS = Object.freeze({
  groups: runGroups,
  routes: runRoutes,
  magpie: runMagpie,
})

function connectionRefused(error) {
  return error?.code === 'ECONNREFUSED' || error?.cause?.code === 'ECONNREFUSED'
}

async function checkGateway(fetchImpl) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 500)
  try {
    const response = await fetchImpl(MODELS_URL, {
      method: 'GET',
      headers: { 'x-api-key': 'magpie' },
      body: undefined,
      signal: controller.signal,
    })
    if (!response.ok) throw new Error('gateway response')
  } finally {
    clearTimeout(timeout)
  }
}

async function waitForGateway(fetchImpl, sleepImpl) {
  for (let attempt = 0; attempt < START_ATTEMPTS; attempt += 1) {
    try {
      await checkGateway(fetchImpl)
      return
    } catch (error) {
      if (!connectionRefused(error)) throw new Error('Magpie pilot gateway check failed')
      if (attempt < START_ATTEMPTS - 1) await sleepImpl(200)
    }
  }
  throw new Error('Magpie pilot gateway did not become ready')
}

async function ensureGateway({ processEnv, fetchImpl, spawnImpl, sleepImpl }) {
  try {
    await checkGateway(fetchImpl)
    return
  } catch (error) {
    if (!connectionRefused(error)) throw new Error('Magpie pilot gateway check failed')
  }

  const child = spawnImpl(process.execPath, [SERVE_CLI], {
    detached: true,
    env: processEnv,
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
    return COMMANDS[parsed.name]({ args: parsed.args, processEnv, home, spawnSyncImpl, fetchImpl })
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
