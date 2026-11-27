#!/usr/bin/env node

import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { MAIN_DEFAULT } from '../agent-routes.mjs'
import { pilotEnv } from '../pilot-env.mjs'
import { availablePickerOptions } from '../picker-policy.mjs'
import { projectAgentReader } from '../project-agents.mjs'
import { resolveRoute } from '../route-policy.mjs'
import { sessionRouting } from '../session-policy.mjs'

const BASE_URL = 'http://127.0.0.1:3445'
const USAGE =
  'Usage: run.mjs [--picker] <skill> <explicit-stage> [-- <claude args...>] | run.mjs --session [-- <claude args...>]'
const FORBIDDEN_ARGS = ['--model', '--settings', '--fallback-model', '--agents']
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

function refuseOverrides(claudeArgs) {
  const overridesRoute = claudeArgs.some((arg) =>
    FORBIDDEN_ARGS.some((name) => arg === name || arg.startsWith(`${name}=`)),
  )
  if (overridesRoute) failUsage()
  return claudeArgs
}

function parseSession(args) {
  if (args.length > 1 && args[1] !== '--') failUsage()
  return { session: true, route: MAIN_DEFAULT, claudeArgs: refuseOverrides(args.slice(2)), picker: true }
}

function parseArguments(args) {
  if (args[0] === '--session') return parseSession(args)
  const picker = args[0] === '--picker'
  const routeArgs = picker ? args.slice(1) : args
  if (routeArgs.length < 2) failUsage()
  const separator = routeArgs.indexOf('--')
  if (separator === -1 && routeArgs.length !== 2) failUsage()
  if (separator !== -1 && separator !== 2) failUsage()
  const claudeArgs = refuseOverrides(separator === -1 ? [] : routeArgs.slice(3))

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

function stageModelEnv(route) {
  return Object.fromEntries(
    ['OPUS', 'SONNET', 'HAIKU', 'FABLE'].map((tier) => [`ANTHROPIC_DEFAULT_${tier}_MODEL`, route]),
  )
}

function inlineSettings(modelEnv, processEnv, claudeSettingsEnv, pickerOptions) {
  const cloudSwitches = Object.fromEntries(CLOUD_SWITCHES.map((key) => [key, '']))
  const settings = {
    env: {
      ANTHROPIC_BASE_URL: BASE_URL,
      ANTHROPIC_AUTH_TOKEN: 'magpie-claude',
      ANTHROPIC_API_KEY: '',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
      ...cloudSwitches,
      ...modelEnv,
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

// Headless `claude -p` decides it is signed in from the process environment
// before it reads --settings, so the session also carries the gateway URL and
// token there. Only cc-magpie sessions get this; plain claude is untouched.
const GATEWAY_ENV = Object.freeze({
  ANTHROPIC_BASE_URL: BASE_URL,
  ANTHROPIC_AUTH_TOKEN: 'magpie-claude',
  ANTHROPIC_API_KEY: '',
})

// `magpie claude run` writes its own tier defaults into the settings it passes
// Claude, which outrank ours; process environment variables outrank both.
function pickerChildEnv(processEnv, home, session, modelEnv) {
  return { ...pilotEnv(processEnv, home), ...(session ? { ...GATEWAY_ENV, ...modelEnv } : {}) }
}

function sessionPlan({ catalogIds, cwd, existsImpl, readFileImpl, writeErrImpl }) {
  const readAgentFile = projectAgentReader({ cwd, existsImpl, readFileImpl })
  const routing = sessionRouting({ catalogIds, readAgentFile })
  if (routing.skipped.length > 0) {
    writeErrImpl(`cc-magpie: not routed this session: ${routing.skipped.join(', ')}\n`)
  }
  const agentArgs = Object.keys(routing.agents).length > 0 ? ['--agents', JSON.stringify(routing.agents)] : []
  return { modelEnv: routing.tierEnv, agentArgs }
}

function modelPlan({ parsed, route, catalogIds, io }) {
  if (parsed.session) return sessionPlan({ catalogIds, ...io })
  return { modelEnv: parsed.picker ? {} : stageModelEnv(route), agentArgs: [] }
}

export async function runClaudeStage({
  args,
  processEnv = process.env,
  claudeSettingsEnv,
  readFileImpl = readFileSync,
  existsImpl = existsSync,
  cwd = process.cwd(),
  home = homedir(),
  fetchImpl = fetch,
  spawnSyncImpl = spawnSync,
  writeErrImpl = (text) => process.stderr.write(text),
}) {
  const parsed = parseArguments(args)
  const { route, claudeArgs, picker } = parsed
  const catalogIds = await requireCatalogRoute(route, fetchImpl)
  const settingsEnv =
    claudeSettingsEnv ?? readClaudeSettingsEnv(processEnv, readFileImpl, home)
  const io = { cwd, existsImpl, readFileImpl, writeErrImpl }
  const { modelEnv, agentArgs } = modelPlan({ parsed, route, catalogIds, io })
  const pickerOptions = picker ? availablePickerOptions({ catalogIds, defaultRoute: route }) : null
  const settings = JSON.stringify(inlineSettings(modelEnv, processEnv, settingsEnv, pickerOptions))
  const command = picker ? 'magpie' : 'claude'
  const launchArgs = ['--settings', settings, '--model', route, ...agentArgs, ...claudeArgs]
  const commandArgs = picker ? ['claude', 'run', ...launchArgs] : launchArgs
  const childEnv = picker ? pickerChildEnv(processEnv, home, parsed.session, modelEnv) : processEnv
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
