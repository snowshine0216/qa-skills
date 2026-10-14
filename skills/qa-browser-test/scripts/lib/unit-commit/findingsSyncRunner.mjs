import { spawnSync } from 'node:child_process'
import { spawn } from 'node:child_process'
import { join, resolve } from 'node:path'
import { closeSync, openSync, readFileSync, unlinkSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

const SYNC_FINDINGS_TIMEOUT_MS = 30 * 60 * 1000

function defaultCli() {
  return resolve(resolveRepoRoot(), 'bin', 'strategy-test-run')
}

export function runFindingsSync({ cli = defaultCli(), strategyTestRunDir, repoRoot, timeout = SYNC_FINDINGS_TIMEOUT_MS }) {
  const args = ['sync-findings', strategyTestRunDir, '--repo-root', repoRoot, '--json']
  const result = spawnSync(cli, args, { encoding: 'utf8', timeout })
  if (result.error?.code === 'ETIMEDOUT' || result.signal === 'SIGTERM') {
    throw new Error(`SYNC_FINDINGS_TIMEOUT after ${timeout} ms (${cli} ${args.join(' ')})`)
  }
  if (result.error) {
    throw new Error(`SYNC_FINDINGS_SPAWN_ERROR: ${result.error.message} (${cli})`)
  }
  if (result.signal) {
    throw new Error(`SYNC_FINDINGS_KILLED: signal ${result.signal} (${cli} ${args.join(' ')})`)
  }
  let payload
  try { payload = JSON.parse(result.stdout.trim()) } catch {
    const exitInfo = result.status !== null ? ` (exit ${result.status})` : ''
    throw new Error(`SYNC_FINDINGS_BAD_JSON${exitInfo}: ${result.stdout || result.stderr}`)
  }
  if (!payload.ok) {
    return { ok: false, syncedFiles: [], alreadyPromoted: [], error: payload, raw: payload }
  }
  return {
    ok: true,
    syncedFiles: payload.applied_files || [],
    alreadyPromoted: payload.already_promoted || [],
    raw: payload,
  }
}

export function runFindingsSyncAsync({ cli = defaultCli(), strategyTestRunDir, repoRoot,
  childToken = randomUUID(), timeout = SYNC_FINDINGS_TIMEOUT_MS }) {
  const args = ['sync-findings', strategyTestRunDir, '--repo-root', repoRoot, '--json']
  const stdoutPath = join(strategyTestRunDir, `.findings-sync-${childToken}.out`)
  const stderrPath = join(strategyTestRunDir, `.findings-sync-${childToken}.err`)
  const [stdoutFd, stderrFd] = openOutputFiles(stdoutPath, stderrPath)
  const child = spawn(cli, args, { detached: true, stdio: ['ignore', stdoutFd, stderrFd],
    env: { ...process.env, QBT_FINDINGS_SYNC_TOKEN: childToken } })
  closeSync(stdoutFd); closeSync(stderrFd)
  const completion = childCompletion(child, { stdoutPath, stderrPath, timeout, cli })
  completion.identity = { token: childToken, pid: child.pid, started_at: new Date().toISOString() }
  return completion
}

function openOutputFiles(stdoutPath, stderrPath) {
  let stdoutFd
  try {
    stdoutFd = openSync(stdoutPath, 'w')
    return [stdoutFd, openSync(stderrPath, 'w')]
  } catch (error) {
    if (Number.isInteger(stdoutFd)) closeSync(stdoutFd)
    removeOutput([stdoutPath, stderrPath])
    throw new Error(`SYNC_FINDINGS_OUTPUT_OPEN_ERROR: ${error.message}`)
  }
}

function removeOutput(paths) {
  for (const path of paths) {
    try { unlinkSync(path) } catch { /* preserve the primary completion result */ }
  }
}

function readOutput(path, stream) {
  try { return readFileSync(path, 'utf8') } catch (error) {
    throw new Error(`SYNC_FINDINGS_OUTPUT_READ_ERROR (${stream}): ${error.message}`)
  }
}

function childCompletion(child, { stdoutPath, stderrPath, timeout, cli }) {
  return new Promise((resolveResult, reject) => {
    let timedOut = false
    let forceTimer
    let abandonTimer
    const clearTimers = () => {
      clearTimeout(timer); clearTimeout(forceTimer); clearTimeout(abandonTimer)
    }
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGTERM')
      forceTimer = setTimeout(() => child.kill('SIGKILL'), 250)
      abandonTimer = setTimeout(() => {
        child.unref()
        reject(new Error(`SYNC_FINDINGS_TIMEOUT after ${timeout} ms`))
      }, 500)
    }, timeout)
    child.once('error', (error) => {
      clearTimers()
      removeOutput([stdoutPath, stderrPath])
      reject(new Error(`SYNC_FINDINGS_SPAWN_ERROR: ${error.message} (${cli})`))
    })
    child.once('close', (code) => {
      clearTimers()
      try {
        if (timedOut) {
          removeOutput([stdoutPath, stderrPath])
          return reject(new Error(`SYNC_FINDINGS_TIMEOUT after ${timeout} ms`))
        }
        const stdout = readOutput(stdoutPath, 'stdout')
        const stderr = readOutput(stderrPath, 'stderr')
        removeOutput([stdoutPath, stderrPath])
        if (code !== 0) return reject(new Error(`SYNC_FINDINGS_FAILED: ${stderr || code}`))
        try { resolveResult(JSON.parse(stdout.trim())) } catch { reject(new Error('SYNC_FINDINGS_BAD_JSON')) }
      } catch (error) {
        removeOutput([stdoutPath, stderrPath])
        reject(error)
      }
    })
  })
}
