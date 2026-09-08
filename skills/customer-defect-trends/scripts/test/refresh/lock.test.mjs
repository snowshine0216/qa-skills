import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { acquireRefreshLock, releaseRefreshLock, withRefreshLock } from '../../lib/refresh/lock.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-lock-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('refresh lock', () => {
  it('reclaims a lock whose pid is dead', async () => {
    const outputRoot = tempRoot()
    writeFileSync(join(outputRoot, 'refresh.lock'), `${JSON.stringify({ pid: 2147483647 }, null, 2)}\n`)
    await acquireRefreshLock(outputRoot)
    await releaseRefreshLock(outputRoot)
  })

  it('throws locked when the stored pid is still alive', async () => {
    const outputRoot = tempRoot()
    writeFileSync(join(outputRoot, 'refresh.lock'), `${JSON.stringify({ pid: process.pid }, null, 2)}\n`)
    await expect(acquireRefreshLock(outputRoot)).rejects.toThrow(/locked|in progress/i)
  })

  it('releases the lock in finally after the callback throws', async () => {
    const outputRoot = tempRoot()
    await expect(withRefreshLock(outputRoot, async () => {
      throw new Error('boom')
    })).rejects.toThrow('boom')
    await acquireRefreshLock(outputRoot)
    await releaseRefreshLock(outputRoot)
  })
})
