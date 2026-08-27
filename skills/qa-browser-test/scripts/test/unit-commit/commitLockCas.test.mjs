import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, hostname } from 'node:os'
import { join } from 'node:path'
import { withCommitLock, withNamedRunLock } from '../../lib/unit-commit/commitLock.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

describe('named lock stale reclaim serialization', () => {
  it('does not unlink a replacement installed after release observes ownership', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'lock-release-cas-'))
    dirs.push(runDir)
    const lockPath = join(runDir, '.commit.lock')
    const replacementPath = join(runDir, '.replacement.lock')
    const releaseObserved = deferred()
    const continueRelease = deferred()
    const replacement = {
      pid: process.pid, hostname: hostname(), token: 'replacement-owner', acquired_at: Date.now(),
    }
    const original = withCommitLock(runDir, async () => 'original', {
      retryMs: 2, timeoutMs: 2000,
      _afterReleaseOwnershipObserved: async () => {
        releaseObserved.resolve()
        await continueRelease.promise
      },
    })
    await releaseObserved.promise
    writeFileSync(replacementPath, JSON.stringify(replacement))
    renameSync(replacementPath, lockPath)
    continueRelease.resolve()

    await expect(original).resolves.toBe('original')
    expect(JSON.parse(readFileSync(lockPath, 'utf8'))).toEqual(replacement)
  })

  it('does not let a second contender replace a stale lock during reclaim', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'lock-cas-'))
    dirs.push(runDir)
    const lockFile = '.dispatch-advance.lock'
    writeFileSync(join(runDir, lockFile), JSON.stringify({
      pid: 999_999_999, hostname: hostname(), token: 'dead-owner', acquired_at: Date.now(),
    }))
    const staleObserved = deferred()
    const continueReclaim = deferred()
    const releases = { first: deferred(), second: deferred() }
    let active = 0
    let maxActive = 0
    const log = []
    const options = {
      retryMs: 2, timeoutMs: 2000, preserveLiveOwner: true,
      _afterStaleDecision: async () => {
        staleObserved.resolve('observed')
        await continueReclaim.promise
      },
    }
    const run = (name) => withNamedRunLock(runDir, lockFile, async () => {
      active += 1
      maxActive = Math.max(maxActive, active)
      log.push(name)
      await releases[name].promise
      active -= 1
    }, options)
    const first = run('first')
    expect(await Promise.race([
      staleObserved.promise,
      new Promise((resolve) => setTimeout(() => resolve('timeout'), 100)),
    ])).toBe('observed')

    const second = run('second')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(log).toEqual([])
    continueReclaim.resolve()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(log).toHaveLength(1)
    expect(maxActive).toBe(1)
    const winner = log[0]
    releases[winner].resolve()
    while (log.length < 2) await new Promise((resolve) => setTimeout(resolve, 2))
    expect(maxActive).toBe(1)
    releases[log[1]].resolve()
    await Promise.all([first, second])
    expect(new Set(log)).toEqual(new Set(['first', 'second']))
  })
})
