import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function pauseFirstAcquiredPublication(fileHandlePrototype) {
  const originalWriteFile = fileHandlePrototype.writeFile
  let release
  const released = new Promise((resolve) => { release = resolve })
  let notifyStarted
  const started = new Promise((resolve) => { notifyStarted = resolve })
  fileHandlePrototype.writeFile = async function delayedFirstHolder(data, ...args) {
    if (notifyStarted && String(data).includes('"acquired_at"')) {
      const notify = notifyStarted
      notifyStarted = null
      notify()
      await released
    }
    return originalWriteFile.call(this, data, ...args)
  }
  return { started, release, restore: () => { fileHandlePrototype.writeFile = originalWriteFile } }
}

function createOwnerTracker(gatePath) {
  let active = 0
  let maximum = 0
  const enter = () => {
    const holder = JSON.parse(readFileSync(`${gatePath}.reclaim`, 'utf8'))
    expect(holder).toMatchObject({ protocol_version: 1, pid: process.pid,
      hostname: expect.any(String), token: expect.stringMatching(/^[0-9a-f-]{36}$/),
      acquired_at: expect.any(Number) })
    active += 1
    maximum = Math.max(maximum, active)
  }
  return { enter, leave: () => { active -= 1 }, active: () => active, maximum: () => maximum }
}

describe('named lock gate publication', () => {
  const tempDirs = []
  afterEach(() => tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it('allows complete publication past an unpublished contender while serializing actual owners', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'named-gate-publication-'))
    tempDirs.push(dir)
    const gatePath = join(dir, 'commit.lock')
    const probe = await open(join(dir, 'probe'), 'w')
    const fileHandlePrototype = Object.getPrototypeOf(probe)
    await probe.close()
    const publication = pauseFirstAcquiredPublication(fileHandlePrototype)

    let releaseSecond
    const secondReleased = new Promise((resolve) => { releaseSecond = resolve })
    let notifySecondEntered
    const secondEntered = new Promise((resolve) => { notifySecondEntered = resolve })
    const owners = createOwnerTracker(gatePath)
    let first, second
    try {
      first = withNamedLockGate(gatePath, async () => { owners.enter(); owners.leave(); return 'first' }, { retryMs: 1, timeoutMs: 150 })
      await publication.started
      second = withNamedLockGate(gatePath, async () => {
        owners.enter()
        notifySecondEntered()
        await secondReleased
        owners.leave()
        return 'second'
      }, { retryMs: 1, timeoutMs: 150 })
      const preReleaseState = await Promise.race([
        secondEntered.then(() => 'entered'),
        delay(30).then(() => 'blocked'),
      ])
      expect(preReleaseState).toBe('entered')
      publication.release()
      await delay(10)
      expect(owners.active()).toBe(1)
      releaseSecond()

      await expect(Promise.all([first, second])).resolves.toEqual(['first', 'second'])
      expect(owners.maximum()).toBe(1)
      expect(existsSync(`${gatePath}.reclaim`)).toBe(false)
      expect(readdirSync(dir)).toEqual(['probe'])
    } finally {
      publication.release()
      releaseSecond()
      await Promise.allSettled([first, second])
      publication.restore()
    }
  })
})
