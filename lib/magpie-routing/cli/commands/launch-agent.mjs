// `cc-magpie gateway install|uninstall`: the launchd agent that keeps the
// pilot gateway running from login. Touches only its own plist and job.

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { renderLaunchAgentPlist } from '../../gateway/launch-agent.mjs'
import { LAUNCH_AGENT_LABEL, gatewayLogPath, launchAgentPath } from '../../gateway/paths.mjs'

const SERVE_CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'serve.mjs')
const done = (status = 0) => ({ status, signal: null })

function launchctl(io, args) {
  return io.spawnSyncImpl('launchctl', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 })
}

function bootout(io) {
  launchctl(io, ['bootout', `gui/${io.uidImpl()}/${LAUNCH_AGENT_LABEL}`])
}

function launchPath(io) {
  return [join(io.home, '.local', 'bin'), dirname(process.execPath), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':')
}

export async function install(io) {
  const plistPath = launchAgentPath(io.home)
  if (io.existsImpl(plistPath)) bootout(io)
  await io.stopRunningImpl(io)
  io.mkdirImpl(dirname(plistPath))
  io.mkdirImpl(dirname(gatewayLogPath(io.home)))
  io.writeFileImpl(plistPath, renderLaunchAgentPlist({ node: process.execPath, serveCli: SERVE_CLI, home: io.home, path: launchPath(io) }))
  const child = launchctl(io, ['bootstrap', `gui/${io.uidImpl()}`, plistPath])
  if (child.error || child.status !== 0) throw new Error(`launchctl bootstrap failed (exit ${child.status ?? 'error'})`)
  io.writeImpl(`Installed launch agent ${LAUNCH_AGENT_LABEL}: the pilot gateway now starts at login and restarts if it stops.\n`)
  io.writeImpl(`Plist: ${plistPath}\nLog:   ${gatewayLogPath(io.home)}\n`)
  return done()
}

export async function uninstall(io) {
  const plistPath = launchAgentPath(io.home)
  if (!io.existsImpl(plistPath)) {
    io.writeImpl('No launch agent installed.\n')
    return done()
  }
  bootout(io)
  io.removeFileImpl(plistPath)
  io.writeImpl(`Removed launch agent ${LAUNCH_AGENT_LABEL}. Start the gateway by hand with cc-magpie gateway start.\n`)
  return done()
}
