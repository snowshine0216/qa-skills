import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { serviceFindingsSyncIntents } from './findingsSyncQueue.mjs'
import { runFindingsSyncAsync } from '../unit-commit/findingsSyncRunner.mjs'

const SUPERVISOR_PATH = fileURLToPath(import.meta.url)
const queueFor = (runDir) => join(runDir, 'control', 'findings_sync_queue.json')
const readQueue = (runDir) => readJson(queueFor(runDir), { intents: [] })

function spawned(child) {
  return new Promise((resolve, reject) => {
    child.once('spawn', resolve)
    child.once('error', reject)
  })
}

export async function launchFindingsSyncSupervisor(runDir, {
  supervisorToken = randomUUID(), executable = process.execPath, env = process.env,
} = {}) {
  const queue = await readQueue(runDir)
  if (!queue.intents.some(({ status }) => status === 'pending' || status === 'running')) return null
  const child = spawn(executable, [SUPERVISOR_PATH, runDir, supervisorToken], {
    detached: true, stdio: 'ignore', env,
  })
  child.unref()
  await spawned(child)
  return { supervisor_pid: child.pid, supervisor_token: supervisorToken }
}

export async function runFindingsSyncSupervisor({
  runDir, supervisorToken, launch = (intent) => runFindingsSyncAsync({
    strategyTestRunDir: intent.strategy_test_run_dir,
    repoRoot: intent.repo_root,
    childToken: intent.child_token,
    timeout: configuredTimeout(),
  }),
}) {
  const workerIdentity = { pid: process.pid, token: supervisorToken }
  let result
  do {
    result = await serviceFindingsSyncIntents(runDir, { workerIdentity, launch })
    const queue = await readQueue(runDir)
    const pending = queue.intents.some(({ status }) => status === 'pending')
    const running = queue.intents.some(({ status }) => status === 'running')
    if (!pending || running) return result
  } while (true)
}

function configuredTimeout() {
  const value = Number(process.env.QBT_FINDINGS_SYNC_TIMEOUT_MS)
  return Number.isInteger(value) && value > 0 ? value : undefined
}

if (isMainModule(import.meta.url)) {
  const [runDir, supervisorToken] = process.argv.slice(2)
  if (!runDir || !supervisorToken) {
    console.error('Usage: findingsSyncSupervisor.mjs <runDir> <supervisorToken>')
    process.exit(1)
  }
  runFindingsSyncSupervisor({ runDir, supervisorToken }).catch((error) => {
    console.error(error.message)
    process.exit(2)
  })
}
