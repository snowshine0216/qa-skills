#!/usr/bin/env node

import { readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { availablePickerOptions } from '../picker-policy.mjs'
import { resolveRoute } from '../route-policy.mjs'

const BASE_URL = 'http://127.0.0.1:3445'
const USAGE = 'Usage: run.mjs [--picker] <skill> <explicit-stage> [-- <claude args...>]'
const FORBIDDEN_ARGS = ['--model', '--settings', '--fallback-model']
const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '::1']
const CLOUD_SWITCHES = [
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY',
  'CLAUDE_CODE_USE_ANTHROPIC_AWS',
  'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD',
  'CLAUDE_CODE_USE_MANTLE',
]

function failUsage() {
  throw new Error(USAGE)
}

function parseArguments(args) {
  const picker = args[0] === '--picker'
  const routeArgs = picker ? args.slice(1) : args
  if (routeArgs.length < 2) failUsage()
  const separator = routeArgs.indexOf('--')
  if (separator === -1 && routeArgs.length !== 2) failUsage()
  if (separator !== -1 && separator !== 2) failUsage()
  const claudeArgs = separator === -1 ? [] : routeArgs.slice(3)
  const overridesRoute = claudeArgs.some((arg) =>
    FORBIDDEN_ARGS.some((name) => arg === name || arg.startsWith(`${name}=`)),
  )
  if (overridesRoute) failUsage()

  const route = resolveRoute({ skill: routeArgs[0], stage: routeArgs[1] })
  return { route, claudeArgs, picker }
}

function extendNoProxy(value) {
  const existing = value?.split(/[ ,]+/).filter(Boolean) ?? []
  const missing = LOOPBACK_HOSTS.filter((host) => !existing.includes(host))
  return [value, ...missing].filter(Boolean).join(',')
}

function selectedEnvValue(processEnv, claudeSettingsEnv, key) {
  return Object.hasOwn(claudeSettingsEnv, key) ? claudeSettingsEnv[key] : processEnv[key]
}

function readClaudeSettingsEnv(processEnv, readFileImpl, home) {
  const configDir = processEnv.CLAUDE_CONFIG_DIR || join(home, '.claude')
  try {
    return JSON.parse(readFileImpl(join(configDir, 'settings.json'), 'utf8')).env ?? {}
  } catch (error) {
    if (error.code === 'ENOENT') return {}
    throw new Error('Claude settings preflight failed')
  }
}

function inlineSettings(route, processEnv, claudeSettingsEnv, pickerOptions) {
  const modelDefaults = Object.fromEntries(
    ['OPUS', 'SONNET', 'HAIKU', 'FABLE'].map((tier) => [
      `ANTHROPIC_DEFAULT_${tier}_MODEL`,
      route,
    ]),
  )
  const cloudSwitches = Object.fromEntries(CLOUD_SWITCHES.map((key) => [key, '']))
  const settings = {
    env: {
      ANTHROPIC_BASE_URL: BASE_URL,
      ANTHROPIC_AUTH_TOKEN: 'magpie-claude',
      ANTHROPIC_API_KEY: '',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
      ...cloudSwitches,
      ...(pickerOptions ? {} : modelDefaults),
      NO_PROXY: extendNoProxy(selectedEnvValue(processEnv, claudeSettingsEnv, 'NO_PROXY')),
      no_proxy: extendNoProxy(selectedEnvValue(processEnv, claudeSettingsEnv, 'no_proxy')),
    },
  }
  if (pickerOptions) {
    settings.modelPicker = { replaceBuiltInOptions: true, options: pickerOptions }
  }
  return settings
}

async function requireCatalogRoute(route, fetchImpl) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 1000)
  try {
    const response = await fetchImpl(`${BASE_URL}/v1/models`, {
      method: 'GET',
      headers: { 'x-api-key': 'magpie' },
      body: undefined,
      signal: controller.signal,
    })
    if (!response.ok) throw new Error('catalog')
    const catalog = await response.json()
    const models = catalog.data ?? []
    if (!models.some(({ id }) => id === route)) {
      throw new Error('Selected Magpie route is unavailable in pilot catalog')
    }
    return models.map(({ id }) => id)
  } catch (error) {
    if (error.message.startsWith('Selected Magpie route')) throw error
    throw new Error('Magpie pilot catalog preflight failed')
  } finally {
    clearTimeout(timeout)
  }
}

export async function runClaudeStage({
  args,
  processEnv = process.env,
  claudeSettingsEnv,
  readFileImpl = readFileSync,
  home = homedir(),
  fetchImpl = fetch,
  spawnSyncImpl = spawnSync,
}) {
  const { route, claudeArgs, picker } = parseArguments(args)
  const catalogIds = await requireCatalogRoute(route, fetchImpl)
  const settingsEnv =
    claudeSettingsEnv ?? readClaudeSettingsEnv(processEnv, readFileImpl, home)
  const pickerOptions = picker ? availablePickerOptions({ catalogIds, defaultRoute: route }) : null
  const settings = JSON.stringify(inlineSettings(route, processEnv, settingsEnv, pickerOptions))
  const command = picker ? 'magpie' : 'claude'
  const commandArgs = picker
    ? ['claude', 'run', '--settings', settings, '--model', route, ...claudeArgs]
    : ['--settings', settings, '--model', route, ...claudeArgs]
  const childEnv = picker
    ? {
        ...processEnv,
        XDG_CONFIG_HOME: join(home, '.config', 'qa-skills-magpie-pilot'),
        XDG_CACHE_HOME: join(home, '.cache', 'qa-skills-magpie-pilot'),
        MAGPIE_ADDR: '127.0.0.1:3445',
        MAGPIE_NO_STATS: '1',
      }
    : processEnv
  const child = spawnSyncImpl(
    command,
    commandArgs,
    { env: childEnv, stdio: 'inherit' },
  )
  if (child.error) throw new Error('Claude stage launch failed')
  return { status: child.status, signal: child.signal }
}

function isMain() {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return false
  }
}

if (isMain()) {
  runClaudeStage({ args: process.argv.slice(2) })
    .then(({ status, signal }) => {
      if (signal) process.kill(process.pid, signal)
      else process.exitCode = status ?? 1
    })
    .catch((error) => {
      process.stderr.write(`${error.message}\n`)
      process.exitCode = 2
    })
}
