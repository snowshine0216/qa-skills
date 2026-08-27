import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, hostname } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
const waitForLine = (stream, expected) => new Promise((resolve, reject) => {
  let output = ''
  stream.on('data', (chunk) => {
    output += chunk
    if (output.includes(expected)) resolve()
  })
  stream.on('error', reject)
})

describe('named reclaim gate crash recovery', () => {
  it('recovers after a SIGKILL inside the gate operation', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'gate-crash-'))
    dirs.push(runDir)
    const lockPath = join(runDir, '.dispatch-advance.lock')
    const moduleUrl = pathToFileURL(join(process.cwd(),
      'skills/qa-browser-test/scripts/lib/unit-commit/namedLockGate.mjs')).href
    const script = `import { withNamedLockGate } from '${moduleUrl}';
      await withNamedLockGate(${JSON.stringify(lockPath)}, async () => {
        console.log('ACQUIRED'); await new Promise(() => {});
      }, { retryMs: 2, timeoutMs: 2000 });`
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], {
      stdio: ['ignore', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS,
    })
    await waitForLine(child.stdout, 'ACQUIRED')
    child.kill('SIGKILL')
    await new Promise((resolve) => child.once('exit', resolve))

    let acquired = false
    await withNamedLockGate(lockPath, async () => { acquired = true }, {
      retryMs: 2, timeoutMs: 1000,
    })
    expect(acquired).toBe(true)
  })

  it('serializes two contenders recovering one dead gate', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'gate-stale-race-'))
    dirs.push(runDir)
    const lockPath = join(runDir, '.dispatch-advance.lock')
    writeFileSync(`${lockPath}.reclaim`, JSON.stringify({
      pid: 999_999_999, hostname: hostname(), token: 'dead-gate', acquired_at: Date.now(),
    }))
    const observed = deferred()
    const continueRecovery = deferred()
    let active = 0
    let maxActive = 0
    const run = () => withNamedLockGate(lockPath, async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 10))
      active -= 1
    }, {
      retryMs: 2, timeoutMs: 2000,
      _afterGateStaleDecision: async () => {
        observed.resolve()
        await continueRecovery.promise
      },
    })
    const first = run()
    await Promise.race([observed.promise, new Promise((_, reject) => setTimeout(
      () => reject(new Error('stale decision not observed')), 200,
    ))])
    const second = run()
    continueRecovery.resolve()
    await Promise.all([first, second])
    expect(maxActive).toBe(1)
  })

  async function expectNoStealBeforeStamp(lockPath, stalePath) {
    writeFileSync(stalePath, JSON.stringify({
      pid: 999_999_999, hostname: hostname(), token: 'dead-gate', acquired_at: Date.now(),
    }))
    const moved = deferred()
    const stamp = deferred()
    const firstRelease = deferred()
    const secondRelease = deferred()
    let active = 0
    let maxActive = 0
    const operation = async (release) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      await release?.promise
      active -= 1
    }
    const first = withNamedLockGate(lockPath, () => operation(firstRelease), {
      retryMs: 2, timeoutMs: 2000,
      _beforeGateStamp: async () => { moved.resolve(); await stamp.promise },
    })
    await moved.promise
    const second = withNamedLockGate(lockPath, () => operation(secondRelease), {
      retryMs: 2, timeoutMs: 2000,
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    stamp.resolve()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(maxActive).toBe(1)
    firstRelease.resolve()
    secondRelease.resolve()
    await Promise.all([first, second])
  }

  it('does not steal a canonical stale gate after rename and before stamp', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'gate-stamp-race-'))
    dirs.push(runDir)
    const lockPath = join(runDir, '.dispatch-advance.lock')
    await expectNoStealBeforeStamp(lockPath, `${lockPath}.reclaim`)
  })

  it('does not steal a reusable tombstone after rename and before stamp', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'owner-stamp-race-'))
    dirs.push(runDir)
    const lockPath = join(runDir, '.dispatch-advance.lock')
    await expectNoStealBeforeStamp(lockPath, `${lockPath}.reclaim.owner-stale`)
  })
})
