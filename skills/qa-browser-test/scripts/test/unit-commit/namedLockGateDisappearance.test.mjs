import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir, hostname } from 'node:os'
import { join } from 'node:path'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'

const fault = vi.hoisted(() => ({ beforeRead: null, afterRename: null }))
vi.mock('node:fs/promises', async (original) => {
  const actual = await original()
  return { ...actual,
    readFile: async (...args) => { await fault.beforeRead?.(...args); return actual.readFile(...args) },
    rename: async (...args) => { await actual.rename(...args); await fault.afterRename?.(...args) },
  }
})
const roots = []
afterEach(async () => {
  fault.beforeRead = null
  fault.afterRename = null
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
const options = { retryMs: 1, timeoutMs: 150 }
const dead = { pid: 999_999_999, hostname: hostname(), token: 'dead-owner', acquired_at: 0 }
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'gate-disappeared-'))
  roots.push(dir)
  const lock = join(dir, 'commit.lock')
  await writeFile(`${lock}.reclaim`, JSON.stringify(dead))
  return lock
}
const deferred = () => {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

it('retries a vanished gate without treating absence as stale ownership', async () => {
  const lock = await fixture()
  let staleDecisions = 0
  fault.beforeRead = async (path) => {
    if (path !== `${lock}.reclaim`) return
    fault.beforeRead = null
    await unlink(path)
  }
  await withNamedLockGate(lock, async () => 'acquired', { ...options,
    _afterGateStaleDecision: () => { staleDecisions += 1 },
  })
  expect(staleDecisions).toBe(0)
})

it.each(['stale', 'corrupt'])('does not resurrect a completed successor hidden by a %s reclaimer', async (snapshot) => {
  const lock = await fixture()
  if (snapshot === 'corrupt') await writeFile(`${lock}.reclaim`, '{broken')
  const entered = deferred()
  const release = deferred()
  let successor
  let staleDecisions = 0
  const acquire = withNamedLockGate(lock, async () => 'reclaimer', { ...options,
    _afterGateStaleDecision: async () => {
      staleDecisions += 1
      await unlink(`${lock}.reclaim`)
      successor = withNamedLockGate(lock, async () => {
        entered.resolve()
        await release.promise
      }, options)
      await entered.promise
    },
  })
  fault.afterRename = async (from, to) => {
    if (from !== `${lock}.reclaim` || !(/\.(owner|detached)-/.test(to))) return
    release.resolve()
    await successor
  }
  try {
    await expect(acquire).resolves.toBe('reclaimer')
    expect(staleDecisions).toBe(1)
    await expect(readFile(`${lock}.reclaim`, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readdir(join(lock, '..'))).toEqual([])
  } finally {
    release.resolve()
    await Promise.allSettled([acquire, successor])
  }
})
