import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, openSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { gatewayLaunchEnv } from '../../gateway/launch-env.mjs'
import { install, uninstall } from './launch-agent.mjs'
import { gatewayLogPath, launchAgentPath } from '../../gateway/paths.mjs'
import { gatewayAnswers, waitForGateway, waitForGatewayDown } from '../../gateway/probe.mjs'
import { PILOT_ADDR, pilotEnv } from '../../pilot-env.mjs'

export const GATEWAY_USAGE = 'Usage: cc-magpie gateway start|stop|status|logs|install|uninstall'

const SERVE_CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'serve.mjs')
const LOG_LINES = '200'

const openLog = (path) => {
  mkdirSync(dirname(path), { recursive: true })
  return openSync(path, 'a')
}

function readStatus({ spawnSyncImpl, processEnv, home }) {
  const child = spawnSyncImpl('magpie', ['status', '--json'], {
    env: pilotEnv(processEnv, home),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 15_000,
  })
  if (child.error || child.status !== 0) return { running: false }
  try {
    return JSON.parse(child.stdout)
  } catch {
    return { running: false }
  }
}

const done = (status = 0) => ({ status, signal: null })

async function start(io) {
  const log = gatewayLogPath(io.home)
  if (await gatewayAnswers(io.fetchImpl)) {
    io.writeImpl(`Magpie pilot gateway already running on ${PILOT_ADDR}.\n`)
    return done()
  }
  const fd = io.openLogImpl(log)
  const child = io.spawnImpl(process.execPath, [SERVE_CLI], {
    detached: true,
    env: gatewayLaunchEnv(io.processEnv),
    stdio: ['ignore', fd, fd],
  })
  child.unref()
  try {
    await waitForGateway(io.fetchImpl, io.sleepImpl)
  } catch (error) {
    throw new Error(`${error.message}; see ${log}`)
  }
  io.writeImpl(`Magpie pilot gateway started on ${PILOT_ADDR}. Log: ${log}\n`)
  return done()
}

function stopTarget(status) {
  if (!status.running) return null
  if (status.addr !== PILOT_ADDR || status.role !== 'serve') {
    throw new Error(`Not stopping: the gateway on ${status.addr} is a magpie ${status.role}, not a pilot serve`)
  }
  return status.pid
}

async function stopRunning(io) {
  const pid = stopTarget(readStatus(io))
  if (!pid) return null
  io.killImpl(pid, 'SIGTERM')
  return (await waitForGatewayDown(io.fetchImpl, io.sleepImpl)) ? pid : -pid
}

async function stop(io) {
  const pid = stopTarget(readStatus(io))
  if (!pid) {
    io.writeImpl('Magpie pilot gateway is not running.\n')
    return done()
  }
  io.killImpl(pid, 'SIGTERM')
  const down = await waitForGatewayDown(io.fetchImpl, io.sleepImpl)
  io.writeImpl(down ? `Magpie pilot gateway stopped (pid ${pid}).\n` : `Sent SIGTERM to pid ${pid}; it is still answering.\n`)
  if (io.existsImpl(launchAgentPath(io.home))) {
    io.writeImpl('The launch agent will start it again; use cc-magpie gateway uninstall to stop it for good.\n')
  }
  return done(down ? 0 : 1)
}

function describeStatus(status) {
  if (!status.running) return 'not running'
  return `running · ${status.role} · pid ${status.pid} · ${status.addr} · magpie ${status.version}`
}

async function status(io) {
  const current = readStatus(io)
  const agent = io.existsImpl(launchAgentPath(io.home)) ? 'installed' : 'not installed'
  io.writeImpl(`gateway       ${describeStatus(current)}\nlaunch agent  ${agent}\nlog           ${gatewayLogPath(io.home)}\n`)
  return done(current.running ? 0 : 1)
}

async function logs(io) {
  const log = gatewayLogPath(io.home)
  if (!io.existsImpl(log)) {
    io.writeImpl(`No gateway log yet at ${log}.\n`)
    return done(1)
  }
  const child = io.spawnSyncImpl('tail', ['-n', LOG_LINES, log], { stdio: 'inherit', timeout: 15_000 })
  return done(child.status ?? 1)
}

const ACTIONS = Object.freeze({ start, stop, status, logs, install, uninstall })

export async function runGateway({
  args,
  processEnv = process.env,
  home = homedir(),
  fetchImpl = fetch,
  spawnImpl = spawn,
  spawnSyncImpl = spawnSync,
  sleepImpl = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  openLogImpl = openLog,
  killImpl = (pid, signal) => process.kill(pid, signal),
  existsImpl = existsSync,
  writeImpl = (text) => process.stdout.write(text),
  writeFileImpl = (path, text) => writeFileSync(path, text, { mode: 0o644 }),
  removeFileImpl = (path) => rmSync(path, { force: true }),
  mkdirImpl = (path) => mkdirSync(path, { recursive: true }),
  uidImpl = () => process.getuid(),
  stopRunningImpl = stopRunning,
}) {
  const action = args.length === 1 ? ACTIONS[args[0]] : undefined
  if (!action) throw new Error(GATEWAY_USAGE)
  const io = {
    processEnv, home, fetchImpl, spawnImpl, spawnSyncImpl, sleepImpl, openLogImpl, killImpl, existsImpl, writeImpl,
    writeFileImpl, removeFileImpl, mkdirImpl, uidImpl, stopRunningImpl,
  }
  return action(io)
}
