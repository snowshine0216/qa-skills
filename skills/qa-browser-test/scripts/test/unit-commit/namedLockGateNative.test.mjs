import { afterEach, expect, it, vi } from 'vitest'
import { readFile, unlink } from 'node:fs/promises'
import { hostname } from 'node:os'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'
import { cleanup, dead, deferred, delay, expectEmpty, fixture, operations, options } from './namedLockGateNative.fixtures.mjs'

const barrier = vi.hoisted(() => ({ afterRead: null, afterLink: null, afterRename: null, beforeLink: null, afterUnlink: null }))
vi.mock('node:fs/promises', async (original) => {
  const native = await original()
  return { ...native,
    readFile: async (...args) => {
      const value = await native.readFile(...args)
      await barrier.afterRead?.(args[0], value)
      return value
    },
    link: async (...args) => {
      await barrier.beforeLink?.(...args)
      try { return await native.link(...args) } finally { await barrier.afterLink?.(...args) }
    },
    rename: async (...args) => { await native.rename(...args); await barrier.afterRename?.(...args) },
    unlink: async (...args) => { await native.unlink(...args); await barrier.afterUnlink?.(...args) },
  }
})
const roots = []
afterEach(async () => {
  for (const key of Object.keys(barrier)) barrier[key] = null
  await cleanup(roots)
})

it.each(['before', 'after'])('keeps the original publisher reserved when displaced %s admission', async (admission) => {
  const { dir, lock, gate } = await fixture(roots, dead)
  const published = deferred(), admit = deferred(), entered = deferred(), release = deferred()
  const ops = operations()
  let successor, successorPublishing = false
  barrier.afterLink = async (_from, to) => {
    if (to !== gate || !successorPublishing || admission !== 'before') return
    barrier.afterLink = null
    published.resolve()
    await admit.promise
  }
  const collector = withNamedLockGate(lock, () => ops.run('collector'), { ...options,
    _afterGateStaleDecision: async ({ gatePath }) => {
      if (gatePath !== gate || successor) return
      await unlink(gate)
      successorPublishing = true
      successor = withNamedLockGate(lock, async () => {
        entered.resolve()
        return ops.run('successor', release)
      }, options)
      await (admission === 'before' ? published.promise : entered.promise)
    },
  })
  barrier.afterRename = async (from) => { if (from === gate) admit.resolve() }
  try {
    await entered.promise
    const contender = withNamedLockGate(lock, () => ops.run('contender'), options)
    await delay(20)
    expect(ops.state.calls).toEqual(['successor'])
    release.resolve()
    await Promise.all([collector, successor, contender])
    expect(ops.state.maximum).toBe(1)
    expect(ops.state.calls.sort()).toEqual(['collector', 'contender', 'successor'])
    await expectEmpty(dir)
  } finally { admit.resolve(); release.resolve(); await Promise.allSettled([collector, successor]) }
})

it('release preserves the actual successor moved after observing its own retired token', async () => {
  const { dir, lock, gate } = await fixture(roots)
  const releaseOwner = deferred(), entered = deferred(), releaseSuccessor = deferred()
  const ops = operations()
  let ownerFinished = false, successor
  const owner = withNamedLockGate(lock, async () => {
    await ops.run('owner', releaseOwner)
    ownerFinished = true
  }, options)
  barrier.afterRead = async (path) => {
    if (path !== gate || !ownerFinished) return
    barrier.afterRead = null
    await unlink(gate)
    successor = withNamedLockGate(lock, async () => {
      entered.resolve()
      return ops.run('successor', releaseSuccessor)
    }, options)
    await entered.promise
  }
  try {
    await delay(5)
    releaseOwner.resolve()
    await entered.promise
    await owner
    const contender = withNamedLockGate(lock, () => ops.run('contender'), options)
    await delay(20)
    expect(ops.state.calls).toEqual(['owner', 'successor'])
    releaseSuccessor.resolve()
    await Promise.all([successor, contender])
    expect(ops.state.maximum).toBe(1)
    await expectEmpty(dir)
  } finally { releaseOwner.resolve(); releaseSuccessor.resolve(); await Promise.allSettled([owner, successor]) }
})

it('uses a new token for every publication attempt and never revives a retired attempt', async () => {
  const { dir, lock, gate } = await fixture(roots, { pid: process.pid, hostname: hostname(), token: 'legacy-live' })
  const attempts = []
  barrier.beforeLink = async (from, to) => {
    if (to === gate) attempts.push({ path: from, holder: JSON.parse(await readFile(from, 'utf8')) })
  }
  barrier.afterLink = async (_from, to) => {
    if (to === gate && attempts.length === 1) await unlink(gate)
  }
  await withNamedLockGate(lock, async () => 'one operation', options)
  expect(attempts.length).toBeGreaterThanOrEqual(2)
  expect(new Set(attempts.map(({ holder }) => holder.token)).size).toBe(attempts.length)
  for (const { path } of attempts) await expect(readFile(path)).rejects.toMatchObject({ code: 'ENOENT' })
  await expectEmpty(dir)
})

it('fences a different active owner detached after the new publisher pre-scan', async () => {
  const { dir, lock, gate } = await fixture(roots, dead)
  const entered = deferred(), release = deferred(), ready = deferred(), publish = deferred(), retired = deferred()
  const ops = operations()
  let owner, contender
  const collector = withNamedLockGate(lock, () => ops.run('collector'), { ...options,
    _afterGateStaleDecision: async ({ gatePath }) => {
      if (gatePath !== gate || owner) return
      await unlink(gate)
      owner = withNamedLockGate(lock, async () => {
        entered.resolve()
        return ops.run('owner', release)
      }, options)
      await entered.promise
      barrier.beforeLink = async (from, to) => {
        if (to !== gate) return
        barrier.beforeLink = null
        barrier.afterUnlink = (path) => { if (path === from) retired.resolve() }
        ready.resolve()
        await publish.promise
      }
      contender = withNamedLockGate(lock, () => ops.run('contender'), options)
      await ready.promise
    },
  })
  barrier.afterRename = async (from) => { if (from === gate) publish.resolve() }
  try {
    await ready.promise
    await retired.promise
    expect(ops.state.calls).toEqual(['owner'])
    release.resolve()
    await Promise.all([owner, contender, collector])
    expect(ops.state.maximum).toBe(1)
    expect(ops.state.calls.sort()).toEqual(['collector', 'contender', 'owner'])
    await expectEmpty(dir)
  } finally { release.resolve(); publish.resolve(); await Promise.allSettled([owner, contender, collector]) }
})
