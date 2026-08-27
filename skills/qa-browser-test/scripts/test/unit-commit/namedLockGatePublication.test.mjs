import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

describe('named lock gate publication', () => {
  const tempDirs = []
  afterEach(() => tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it('does not expose an empty gate that a contender can restore without an owner', async () => {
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
    try {
      const first = withNamedLockGate(gatePath, async () => 'first', { retryMs: 1, timeoutMs: 150 })
      await publicationStarted
      const second = withNamedLockGate(gatePath, async () => {
        notifySecondEntered()
        await secondReleased
        return 'second'
      }, { retryMs: 1, timeoutMs: 150 })
      const preReleaseState = await Promise.race([
        secondEntered.then(() => 'entered'),
        delay(30).then(() => 'blocked'),
      ])
      expect(preReleaseState).toBe('blocked')
      releasePublication()
      releaseSecond()

      await expect(Promise.all([first, second])).resolves.toEqual(['first', 'second'])
      expect(existsSync(`${gatePath}.reclaim`)).toBe(false)
    } finally {
      releasePublication()
      releaseSecond()
      fileHandlePrototype.writeFile = originalWriteFile
    }
  })
})
