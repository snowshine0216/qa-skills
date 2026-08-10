import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createLease } from '../../lib/campaign/lease.mjs'

describe('campaign lease', () => {
  it('claims with wx, identifies stale owners, and only releases after a terminal append', async () => {
    const calls = []
    const lease = createLease({
      fs: { open: async (_path, flag) => { calls.push(flag); return { writeFile: async () => {}, close: async () => {} } }, readFile: async () => JSON.stringify({ host: 'local' }), unlink: async () => calls.push('unlink'), rename: async () => {}, rm: async () => {}, stat: async () => ({ mtimeMs: 0 }) },
      path: '/lease', now: () => '2026-08-09T00:00:00.000Z', hostname: 'local', pid: 1, token: 'lease-token', staleAfterMs: 1, terminalEventExists: async () => false,
    })
    await lease.acquire({ owner: 'new' })
    await expect(lease.release()).rejects.toThrow(/terminal/i)
    expect(calls).toEqual(['wx'])
    expect(lease.ownerState({ acquired_at: '2020-01-01T00:00:00.000Z' })).toMatchObject({ stale: true })
  })

  it('releases only after the injected durable terminal-event check passes', async () => {
    const calls = []
    const lease = createLease({ fs: { open: async () => ({ writeFile: async () => {}, close: async () => {} }), readFile: async path => { if (path.endsWith('.reclaiming')) throw Object.assign(new Error('absent'), { code: 'ENOENT' }); return JSON.stringify({ token: 'lease-token' }) }, unlink: async () => calls.push('unlink'), rename: async () => {}, rm: async () => {}, stat: async () => ({ mtimeMs: 0 }) }, path: '/lease', now: () => '2026-08-09T00:00:00.000Z', hostname: 'local', pid: 1, token: 'lease-token', terminalEventExists: async () => true })
    await lease.acquire({ owner: 'new' })
    await lease.release()
    expect(calls).toEqual(['unlink'])
  })

  it('preserves non-EEXIST open failures without misreporting lease contention', async () => {
    const denied = Object.assign(new Error('permission denied'), { code: 'EACCES' })
    const lease = createLease({ fs: { open: async () => { throw denied }, readFile: async () => { throw new Error('must not inspect') }, unlink: async () => {}, rename: async () => {}, rm: async () => {}, stat: async () => ({ mtimeMs: 0 }) }, path: '/lease', now: () => '2026-08-09T00:00:00.000Z' })
    await expect(lease.acquire({ owner: 'new' })).rejects.toBe(denied)
  })

  it('does not let an old release token delete a successor lease', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-lease-'))
    const path = join(root, 'attempt.json')
    const fs = await import('node:fs/promises')
    const lease = createLease({ fs, path, now: () => '2026-08-09T00:00:00.000Z', hostname: 'local', pid: 1, token: (() => { const tokens = ['first-token', 'successor-token']; return () => tokens.shift() })(), terminalEventExists: async () => true })
    try {
      const first = await lease.acquire({ owner: 'first' })
      await lease.release(first.token)
      const successor = await lease.acquire({ owner: 'successor' })
      await lease.release('old-token')
      await expect(readFile(path, 'utf8')).resolves.toContain(successor.token)
      await lease.release(successor.token)
    } finally { await rm(root, { recursive: true, force: true }) }
  })

  it('treats a default permission-denied liveness probe as live', async () => {
    const root = await mkdtemp(join(tmpdir(), 'campaign-lease-'))
    const path = join(root, 'attempt.json')
    const denied = Object.assign(new Error('not permitted'), { code: 'EPERM' })
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => { throw denied })
    const lease = createLease({ fs: await import('node:fs/promises'), path, now: () => '2026-08-09T00:00:00.000Z', hostname: 'local', pid: 1 })
    await writeFile(path, `${JSON.stringify({ schema_version: 1, token: 'existing', pid: 41, host: 'local', acquired_at: '2020-01-01T00:00:00.000Z' })}\n`)
    try {
      await expect(lease.acquire({ owner: 'new' })).rejects.toThrow(/active local owner/i)
      await expect(lease.inspect()).resolves.toMatchObject({ state: 'live-local', reclaimable: false })
    } finally { kill.mockRestore(); await rm(root, { recursive: true, force: true }) }
  })
})
