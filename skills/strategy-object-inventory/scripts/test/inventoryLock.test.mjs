import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { withInventoryLock, DEFAULT_MAX_AGE_MS, DEFAULT_TIMEOUT_MS } from '../lib/inventoryLock.mjs'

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
})
