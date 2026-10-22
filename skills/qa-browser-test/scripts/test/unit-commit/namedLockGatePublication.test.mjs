import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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
    const originalWriteFile = fileHandlePrototype.writeFile
    let releasePublication
    const publicationReleased = new Promise((resolve) => { releasePublication = resolve })
    let publicationBlocked
    const publicationStarted = new Promise((resolve) => { publicationBlocked = resolve })
    fileHandlePrototype.writeFile = async function delayedFirstHolder(data, ...args) {
      if (publicationBlocked && String(data).includes('"acquired_at"')) {
        const notify = publicationBlocked
        publicationBlocked = null
        notify()
        await publicationReleased
      }
      return originalWriteFile.call(this, data, ...args)
    }

    let releaseSecond
    const secondReleased = new Promise((resolve) => { releaseSecond = resolve })
    let notifySecondEntered
    const secondEntered = new Promise((resolve) => { notifySecondEntered = resolve })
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
    let first, second
    try {
      first = withNamedLockGate(gatePath, async () => { enter(); active -= 1; return 'first' }, { retryMs: 1, timeoutMs: 150 })
      await publicationStarted
      second = withNamedLockGate(gatePath, async () => {
        enter()
        notifySecondEntered()
        await secondReleased
        active -= 1
        return 'second'
      }, { retryMs: 1, timeoutMs: 150 })
      const preReleaseState = await Promise.race([
        secondEntered.then(() => 'entered'),
        delay(30).then(() => 'blocked'),
      ])
      expect(preReleaseState).toBe('entered')
      releasePublication()
      await delay(10)
      expect(active).toBe(1)
      releaseSecond()

      await expect(Promise.all([first, second])).resolves.toEqual(['first', 'second'])
      expect(maximum).toBe(1)
      expect(existsSync(`${gatePath}.reclaim`)).toBe(false)
      expect(readdirSync(dir)).toEqual(['probe'])
    } finally {
      releasePublication()
      releaseSecond()
      await Promise.allSettled([first, second])
      fileHandlePrototype.writeFile = originalWriteFile
    }
  })
})
