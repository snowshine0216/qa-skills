#!/usr/bin/env node

import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

import { prepareClaudeSubscriptionStart } from '../proxy-policy.mjs'

const PREFLIGHT_ERROR = 'Magpie pilot gateway preflight failed'

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function prepareLaunchEnv(processEnv) {
  const home = homedir()
  const claudeDir = processEnv.CLAUDE_CONFIG_DIR || join(home, '.claude')
  const settings = readJson(join(claudeDir, 'settings.json'))
  const pilotRoot = join(home, '.config', 'qa-skills-magpie-pilot')
  const providerData = readJson(join(pilotRoot, 'magpie', 'providers.json'))
  const providers = providerData.providers
  const claude = providers.find(({ id }) => id === 'claude')
  const accounts = Object.keys(claude?.accountProxies ?? {})
  const inputs = {
    processEnv,
    claudeSettingsEnv: settings.env ?? {},
    magpieProviders: providers,
  }
  const providerEnv = prepareClaudeSubscriptionStart(inputs)
  accounts.forEach((claudeAccount) =>
    prepareClaudeSubscriptionStart({ ...inputs, claudeAccount }),
  )

  return {
    ...providerEnv,
    XDG_CONFIG_HOME: pilotRoot,
    XDG_CACHE_HOME: join(home, '.cache', 'qa-skills-magpie-pilot'),
    MAGPIE_ADDR: '127.0.0.1:3445',
    MAGPIE_NO_STATS: '1',
  }
}

function refuse(message) {
  process.stderr.write(`${message}\n`)
  process.exitCode = 2
}

const args = process.argv.slice(2)
const desktop = args.length === 1 && args[0] === '--desktop'

if (args.length > 0 && !desktop) {
  refuse('Usage: serve.mjs [--desktop]')
} else {
  let launchEnv
  try {
    launchEnv = prepareLaunchEnv(process.env)
  } catch {
    refuse(PREFLIGHT_ERROR)
  }

  if (launchEnv) {
    const child = spawnSync('magpie', desktop ? [] : ['serve'], {
      env: launchEnv,
      stdio: 'inherit',
    })
    if (child.error) {
      process.stderr.write('Magpie pilot gateway launch failed\n')
      process.exitCode = 1
    } else if (child.signal) {
      process.kill(process.pid, child.signal)
    } else {
      process.exitCode = child.status ?? 1
    }
  }
}
