import { link, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createFilesystemProjectionLock } from '../../lib/campaign/projectionLock.mjs'
import { createOwnerLock } from '../../lib/campaign/ownerLock.mjs'

const now = () => '2026-08-09T00:00:00.000Z'
const localHost = 'campaign-host'
const lockPathFor = root => join(root, '.campaign-projection.lock')
const readOwner = async path => JSON.parse(await readFile(path, 'utf8'))
const owner = ({ token = 'owner-token', pid = 41, host = localHost, acquired_at = '2020-01-01T00:00:00.000Z' } = {}) => ({ schema_version: 1, token, pid, host, acquired_at })

const lockWith = async ({ owner: existing, alive, token = 'recovery-token', fs: overrides = {} } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'projection-lock-'))
  const path = lockPathFor(root)
  if (existing) await writeFile(path, `${JSON.stringify(existing)}\n`)
  const fs = { open, readFile, rename: async (...args) => (await import('node:fs/promises')).rename(...args), rm, stat: async (...args) => (await import('node:fs/promises')).stat(...args), ...overrides }
  const dependencies = { root, fs, now, hostname: localHost, pid: 99, staleAfterMs: 1, token, attempts: 1 }
  if (alive) dependencies.isLocalProcessAlive = alive
  return { root, path, lock: createFilesystemProjectionLock(dependencies), cleanup: () => rm(root, { recursive: true, force: true }) }
}

describe('campaign projection lock ownership recovery', () => {
  it('requires a link boundary so changed successors can be restored atomically', () => {
    expect(() => createOwnerLock({
      fs: { open, readFile, stat: async () => ({ mtimeMs: 0 }), rename, rm, unlink: async () => {} },
      path: '/tmp/owner.lock', now, hostname: localHost, pid: 99, isLocalProcessAlive: () => false,
    })).toThrow(/link/i)
  })

  it('never reclaims a live local owner solely because it is old', async () => {
    const fixture = await lockWith({ owner: owner(), alive: () => true })
    try {
      await expect(fixture.lock.withLock(async () => {})).rejects.toThrow(/timed out/i)
      expect(await readOwner(fixture.path)).toMatchObject({ token: 'owner-token' })
    } finally { await fixture.cleanup() }
  })

  it('atomically quarantines a dead local owner before removing it', async () => {
    const calls = []
    const fixture = await lockWith({ owner: owner(), fs: { rename: async (...args) => { calls.push(['rename', ...args]); return (await import('node:fs/promises')).rename(...args) }, rm: async (...args) => { calls.push(['rm', ...args]); return rm(...args) } } })
    try {
      await fixture.lock.withLock(async () => {})
      expect(calls[0]).toEqual(['rename', fixture.path, `${fixture.path}.quarantine-recovery-token`])
      expect(calls[1]).toEqual(['rm', `${fixture.path}.quarantine-recovery-token`, { force: true }])
    } finally { await fixture.cleanup() }
  })

  it('fails closed for a foreign or unknown host owner', async () => {
    const fixture = await lockWith({ owner: owner({ host: 'other-host' }) })
    try { await expect(fixture.lock.withLock(async () => {})).rejects.toThrow('foreign owner requires operator recovery') } finally { await fixture.cleanup() }
  })

  it('reclaims a malformed local owner only after the lock path is stale', async () => {
    const fixture = await lockWith({ owner: { host: localHost }, token: 'fresh-token', fs: { stat: async () => ({ mtimeMs: 0 }) } })
    try { await expect(fixture.lock.withLock(async () => {})).resolves.toBeUndefined() } finally { await fixture.cleanup() }
  })

  it('does not reclaim a fresh malformed local owner', async () => {
    const fixture = await lockWith({ owner: { host: localHost }, fs: { stat: async () => ({ mtimeMs: Date.parse(now()) }) } })
    try {
      await expect(fixture.lock.withLock(async () => {})).rejects.toThrow(/timed out/i)
      expect(await readOwner(fixture.path)).toMatchObject({ host: localHost })
    } finally { await fixture.cleanup() }
  })

  it('treats a default permission-denied liveness probe as live', async () => {
    const denied = Object.assign(new Error('not permitted'), { code: 'EPERM' })
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => { throw denied })
    const fixture = await lockWith({ owner: owner() })
    try {
      await expect(fixture.lock.withLock(async () => {})).rejects.toThrow(/timed out/i)
      await expect(fixture.lock.ownerLock.inspect()).resolves.toMatchObject({ state: 'live-local', reclaimable: false })
    } finally { kill.mockRestore(); await fixture.cleanup() }
  })

  it('does not let an old token release a successor lock', async () => {
    const fixture = await lockWith({ token: (() => { const tokens = ['first-token', 'successor-token']; return () => tokens.shift() })() })
    try {
      const first = await fixture.lock.ownerLock.acquire()
      await fixture.lock.ownerLock.release(first.token)
      const successor = await fixture.lock.ownerLock.acquire()
      await fixture.lock.ownerLock.release('old-token')
      expect(await readOwner(fixture.path)).toMatchObject({ token: successor.token })
      await fixture.lock.ownerLock.release(successor.token)
    } finally { await fixture.cleanup() }
  })

  it('restores a successor that wins the reclaimer race without leaving quarantine debris', async () => {
    const root = await mkdtemp(join(tmpdir(), 'owner-lock-race-')); const path = join(root, '.owner.lock')
    const dead = owner({ token: 'dead-owner', pid: 41 }); const successor = owner({ token: 'successor', pid: 202, acquired_at: '2026-08-09T00:00:00.000Z' })
    await writeFile(path, `${JSON.stringify(dead)}\n`)
    let interleaved = false
    const fs = {
      open, readFile, stat: async (...args) => (await import('node:fs/promises')).stat(...args), link, rm,
      unlink: async (...args) => (await import('node:fs/promises')).unlink(...args),
      rename: async (from, to) => {
        if (!interleaved && from === path) { interleaved = true; await writeFile(path, `${JSON.stringify(successor)}\n`); }
        return rename(from, to)
      },
    }
    const lock = createOwnerLock({ fs, path, now, hostname: localHost, pid: 99, isLocalProcessAlive: pid => pid === successor.pid, token: 'reclaimer' })
    try {
      await expect(lock.acquire()).rejects.toMatchObject({ code: 'EOWNERACTIVE' })
      expect(await readOwner(path)).toMatchObject({ token: successor.token })
      await expect(readFile(`${path}.quarantine-reclaimer`, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('does not let a third contender acquire while a dead owner is quarantined', async () => {
    const root = await mkdtemp(join(tmpdir(), 'owner-lock-third-contender-')); const path = join(root, '.owner.lock')
    await writeFile(path, `${JSON.stringify(owner({ token: 'dead-owner', pid: 41 }))}\n`)
    const third = createOwnerLock({ fs: { open, readFile, stat: async (...args) => (await import('node:fs/promises')).stat(...args), rename, rm, unlink: async (...args) => (await import('node:fs/promises')).unlink(...args), link }, path, now, hostname: localHost, pid: 303, isLocalProcessAlive: pid => [99, 303].includes(pid), token: 'third' })
    let thirdResult
    const fs = {
      open, readFile, stat: async (...args) => (await import('node:fs/promises')).stat(...args), link, rm,
      unlink: async (...args) => (await import('node:fs/promises')).unlink(...args),
      rename: async (from, to) => {
        await rename(from, to)
        if (from === path) thirdResult = await third.acquire().then(value => ({ value }), error => ({ error }))
      },
    }
    const reclaimer = createOwnerLock({ fs, path, now, hostname: localHost, pid: 99, isLocalProcessAlive: pid => pid === 303, token: 'reclaimer' })
    try {
      const recovered = await reclaimer.acquire()
      expect(thirdResult?.error).toMatchObject({ code: 'EOWNERACTIVE' })
      expect(await readOwner(path)).toMatchObject({ token: recovered.token })
      await reclaimer.release(recovered.token)
    } finally { await rm(root, { recursive: true, force: true }) }
  })
})
