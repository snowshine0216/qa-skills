import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, closeSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withInventoryLock, startRefreshTimer, DEFAULT_MAX_AGE_MS, DEFAULT_TIMEOUT_MS } from '../lib/inventoryLock.mjs'

let tmpDir
beforeEach(() => { tmpDir = mkdtempSync(join(tmpdir(), 'inv-lock-')) })
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

describe('withInventoryLock', () => {
  it('runs the callback and returns its result', async () => {
    const result = await withInventoryLock(tmpDir, async () => 'hello')
    expect(result).toBe('hello')
  })

  it('serializes two sequential calls — both results persist', async () => {
    const acc = []
    await withInventoryLock(tmpDir, async () => { acc.push(1) })
    await withInventoryLock(tmpDir, async () => { acc.push(2) })
    expect(acc).toEqual([1, 2])
  })

  it('releases the lock even when the callback throws', async () => {
    await expect(withInventoryLock(tmpDir, async () => { throw new Error('boom') })).rejects.toThrow('boom')
    // Lock should be released — second acquisition must succeed
    await expect(withInventoryLock(tmpDir, async () => 'ok')).resolves.toBe('ok')
  })

  it('retains the 30-second stale-lock max age and 60-second acquisition timeout', () => {
    // Pinned by the v2 snapshot migration: promotion is still a sub-second directory
    // swap, so these windows must not drift when the storage layout changes.
    expect(DEFAULT_MAX_AGE_MS).toBe(30 * 1000)
    expect(DEFAULT_TIMEOUT_MS).toBe(60 * 1000)
  })

  it('keeps timeout > max-age so a waiter can always break a stale lock before timing out', () => {
    // Guards the timeout-before-stale-break trap: if TIMEOUT <= MAX_AGE a waiter
    // could give up before the holder's lock becomes breakable.
    expect(DEFAULT_TIMEOUT_MS).toBeGreaterThan(DEFAULT_MAX_AGE_MS)
  })

  // The lock-steal interleaving the final review proved: holder A's lock is stale-broken by
  // B, B enters the critical section, then A's finally deletes B's lock file — leaving B
  // inside with no lock on disk, so a third process walks straight in. Under v2 that means
  // two writers in promoteStaging's multi-step directory swap and a silently lost merge.
  it('does not delete a lock file that is no longer its own', async () => {
    const { existsSync, readFileSync, writeFileSync, rmSync: rmFile } = await import('node:fs')
    const lockPath = join(tmpDir, '.inventory.lock')

    await withInventoryLock(tmpDir, async () => {
      // Simulate another party breaking our lock and installing its own: unlink then
      // create, exactly as tryBreakStale + open('wx') would.
      rmFile(lockPath, { force: true })
      writeFileSync(lockPath, JSON.stringify({ pid: 424242, ts: Date.now(), nonce: 'other-party' }))
    })

    expect(existsSync(lockPath)).toBe(true)
    expect(JSON.parse(readFileSync(lockPath, 'utf8')).nonce).toBe('other-party')
  })

  it('refreshes the lock during a long hold so a waiter cannot stale-break it', async () => {
    const maxAgeMs = 150
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

    await withInventoryLock(tmpDir, async () => {
      await sleep(500) // well past maxAgeMs — only an active refresh keeps this lock fresh
      await expect(
        withInventoryLock(tmpDir, async () => 'stolen', { maxAgeMs, timeoutMs: 60, retryMs: 10 }),
      ).rejects.toThrow(/LOCK_TIMEOUT/)
    }, { maxAgeMs })
  })

  // A refresh must never leave the payload momentarily unreadable: release reads the file to
  // check ownership, and a failed parse there reads as "not ours" and leaks the lock file
  // until it goes stale. isStale() also parses it, so an empty read would mis-signal staleness.
  it('keeps the lock payload parseable at every instant during refreshes', async () => {
    const { readFileSync } = await import('node:fs')
    const lockPath = join(tmpDir, '.inventory.lock')
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const bad = []

    await withInventoryLock(tmpDir, async () => {
      for (let i = 0; i < 400; i++) {
        try {
          const holder = JSON.parse(readFileSync(lockPath, 'utf8'))
          if (typeof holder.nonce !== 'string') bad.push(holder)
        } catch (err) { bad.push(err.message) }
        if (i % 40 === 0) await sleep(1)
      }
    }, { maxAgeMs: 15 }) // refresh every 5ms — many refreshes across the read loop

    expect(bad).toEqual([])
  })

  it('breaks a stale lock (expired by age)', async () => {
    // Acquire and release normally to create+delete the lock; then simulate stale by
    // writing a lock with a very old timestamp and re-acquiring with zero tolerance
    const { writeFileSync } = await import('node:fs')
    const lockPath = join(tmpDir, '.inventory.lock')
    // Write a lock file with an old mtime-equivalent (ts far in the past)
    writeFileSync(lockPath, JSON.stringify({ pid: 9999999, ts: Date.now() - 200_000 }))
    // Acquire with maxAgeMs=1 (anything older than 1ms is stale)
    const result = await withInventoryLock(tmpDir, async () => 'after-stale', { maxAgeMs: 1 })
    expect(result).toBe('after-stale')
  })

  // P1: if the refresh keeps failing (disk full, closed fd) the lock silently goes stale
  // mid-hold with zero diagnostic. Force a REAL write failure — close the handle's own fd out
  // from under it (EBADF on the next write) — rather than mocking fs, and confirm the operator
  // is warned, naming the lock path.
  describe('startRefreshTimer', () => {
    it('warns naming the lock path when a refresh keeps failing, without throwing', async () => {
      const lockPath = join(tmpDir, '.inventory.lock')
      const fh = await open(lockPath, 'w')
      closeSync(fh.fd) // every subsequent write through fh now fails with a real EBADF
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const timer = startRefreshTimer(fh, 'nonce-x', 15, lockPath) // intervalMs = 5ms
      await new Promise((resolve) => setTimeout(resolve, 40))
      clearInterval(timer)

      expect(warnSpy).toHaveBeenCalled()
      expect(warnSpy.mock.calls.some(([msg]) => msg.includes(lockPath))).toBe(true)
      warnSpy.mockRestore()
    })
  })
})
