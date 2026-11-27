#!/usr/bin/env node

import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'

const CLI_DIR = dirname(fileURLToPath(import.meta.url))
const RUN_CLI = join(CLI_DIR, 'run.mjs')
const SERVE_CLI = join(CLI_DIR, 'serve.mjs')
const MODELS_URL = 'http://127.0.0.1:3445/v1/models'
const USAGE =
  'Usage: cc-magpie [--magpie-status|--magpie-settings|--magpie <args...>|<claude args...>]'
const START_ATTEMPTS = 40

function pilotEnv(processEnv, home) {
  return {
    ...processEnv,
    XDG_CONFIG_HOME: join(home, '.config', 'qa-skills-magpie-pilot'),
    XDG_CACHE_HOME: join(home, '.cache', 'qa-skills-magpie-pilot'),
    MAGPIE_ADDR: '127.0.0.1:3445',
    MAGPIE_NO_STATS: '1',
  }
}

function parseMode(args) {
  if (args[0] === '--magpie-status') {
    if (args.length !== 1) throw new Error(USAGE)
    return { command: ['status'] }
  }
  if (args[0] === '--magpie-settings') {
    if (args.length !== 1) throw new Error(USAGE)
    return { command: ['settings', 'list'] }
  }
  if (args[0] === '--magpie') {
    if (args.length < 2) throw new Error(USAGE)
    return { command: args.slice(1) }
  }
  return { claudeArgs: args }
}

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
  const mode = parseMode(args)
  if (mode.command) {
    return childResult(
      spawnSyncImpl('magpie', mode.command, {
        env: pilotEnv(processEnv, home),
        stdio: 'inherit',
      }),
    )
  }

  await ensureGateway({ processEnv, fetchImpl, spawnImpl, sleepImpl })
  return childResult(
    spawnSyncImpl(
      process.execPath,
      [RUN_CLI, '--picker', 'qa-test-plan', 'draft', '--', ...mode.claudeArgs],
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
