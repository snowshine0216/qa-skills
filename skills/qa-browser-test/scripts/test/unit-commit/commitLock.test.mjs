import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir, hostname } from 'node:os'
import { join } from 'node:path'
import { staleLockDecision, withCommitLock, DEFAULT_MAX_AGE_MS, DEFAULT_TIMEOUT_MS } from '../../lib/unit-commit/commitLock.mjs'

describe('staleLockDecision (pure)', () => {
  const NOW = 1_000_000

  it('keeps a fresh lock held by a live pid', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'h', acquired_at: NOW - 1000 },
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => true,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: false, reason: 'held' })
  })

  it('reclaims a lock whose holder pid is dead on the same host', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'h', acquired_at: NOW - 1000 },
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => false,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: true, reason: 'dead_pid' })
  })

  it('reclaims a lock older than maxAge regardless of pid liveness (cross-host)', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'other', acquired_at: NOW - 120_000 },
      mtimeMs: NOW - 120_000,
      now: NOW,
      hostname: 'h',
      isAlive: () => true,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: true, reason: 'expired' })
  })

  it('does NOT use pid-liveness across hosts (only age can reclaim foreign-host locks)', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'other', acquired_at: NOW - 1000 },
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => false,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: false, reason: 'held' })
  })

  it('treats an unparseable/empty holder as stale (corrupt lockfile)', () => {
    const d = staleLockDecision({
      holder: null,
      mtimeMs: NOW - 1000,
      now: NOW,
      hostname: 'h',
      isAlive: () => true,
      maxAgeMs: 60_000,
    })
    expect(d).toEqual({ stale: true, reason: 'corrupt' })
  })

  // F2: same-host dead pid with fresh mtime must be reclaimed (dead_pid) regardless of age
  it('reclaims same-host dead pid even when mtime is fresh (age < maxAge) — F2', () => {
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'h', acquired_at: NOW - 1000 },
      mtimeMs: NOW - 1000,   // fresh — well under any maxAge
      now: NOW,
      hostname: 'h',
      isAlive: () => false,  // pid is dead
      maxAgeMs: 35 * 60 * 1000,  // large maxAge (the new F2 value)
    })
    expect(d).toEqual({ stale: true, reason: 'dead_pid' })
  })

  // F2: a live foreign-host holder whose mtime age is between old 60s and new maxAge must NOT be reclaimed
  it('does NOT reclaim a foreign-host live holder whose age is between 60s and new maxAge — F2', () => {
    const AGE_MS = 5 * 60 * 1000  // 5 minutes — old code would expire, new should not
    const d = staleLockDecision({
      holder: { pid: 4242, hostname: 'other', acquired_at: NOW - AGE_MS },
      mtimeMs: NOW - AGE_MS,
      now: NOW,
      hostname: 'h',
      isAlive: () => true,
      maxAgeMs: DEFAULT_MAX_AGE_MS,
    })
    expect(d).toEqual({ stale: false, reason: 'held' })
  })

  // F2: DEFAULT_MAX_AGE_MS and DEFAULT_TIMEOUT_MS must be at least 35 minutes (> SYNC_FINDINGS 30 min)
  it('DEFAULT_MAX_AGE_MS is at least 35 minutes — F2 invariant', () => {
    expect(DEFAULT_MAX_AGE_MS).toBeGreaterThanOrEqual(35 * 60 * 1000)
  })

  it('DEFAULT_TIMEOUT_MS is at least 35 minutes — F2 invariant', () => {
    expect(DEFAULT_TIMEOUT_MS).toBeGreaterThanOrEqual(35 * 60 * 1000)
  })
})

describe('withCommitLock (shell, real fs)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'lock-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('serializes two concurrent holders — no interleave', async () => {
    const log = []
    const job = (tag) => withCommitLock(runDir, async () => {
      log.push(`${tag}-start`)
      await new Promise((r) => setTimeout(r, 20))
      log.push(`${tag}-end`)
    }, { retryMs: 5 })
    await Promise.all([job('a'), job('b')])
    // Whichever ran first must fully complete before the other starts.
    const aFirst = log[0] === 'a-start'
    expect(log).toEqual(aFirst ? ['a-start', 'a-end', 'b-start', 'b-end'] : ['b-start', 'b-end', 'a-start', 'a-end'])
  })

  it('releases the lock when fn throws (lockfile gone afterward)', async () => {
    await expect(withCommitLock(runDir, async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
    // and a subsequent acquire succeeds
    let ran = false
    await withCommitLock(runDir, async () => { ran = true })
    expect(ran).toBe(true)
  })

  it('reclaims a stale lockfile left by a dead pid on this host', async () => {
    // Forge a stale lock: dead pid (use an impossibly-high pid), old enough handled by dead_pid path.
    writeFileSync(join(runDir, '.commit.lock'), JSON.stringify({ pid: 999_999_999, hostname: hostname(), acquired_at: Date.now() }))
    let ran = false
    await withCommitLock(runDir, async () => { ran = true }, { retryMs: 5, timeoutMs: 5000 })
    expect(ran).toBe(true)
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })

  it('does not unlink a replacement lock when the original holder releases', async () => {
    const lockPath = join(runDir, '.commit.lock')
    const replacement = { pid: process.pid, hostname: hostname(), acquired_at: Date.now(), token: 'replacement' }
    await withCommitLock(runDir, async () => {
      writeFileSync(lockPath, JSON.stringify(replacement))
    })

    expect(JSON.parse(readFileSync(lockPath, 'utf8'))).toEqual(replacement)
  })

  // F1: if writeFile fails after open() succeeds, lock must not be stranded
  it('releases lockfile when writeFile fails after open() — no stranded lock (F1)', async () => {
    // Inject a writeFile failure via the exported fault-injection hook
    const err = new Error('Simulated ENOSPC')
    err.code = 'ENOSPC'
    let ran = false
    // The hook throws on the first writeFile call, simulating ENOSPC after O_EXCL create succeeds.
    await expect(
      withCommitLock(runDir, async () => { ran = true }, { _writeFileFault: err })
    ).rejects.toThrow('ENOSPC')
    expect(ran).toBe(false)
    // Lockfile must be gone — lock was cleaned up before rethrowing
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
    // Subsequent acquire must succeed
    let ranAfter = false
    await withCommitLock(runDir, async () => { ranAfter = true })
    expect(ranAfter).toBe(true)
  })

  it('forwards an active validated claim without reacquiring and expires it on exit', async () => {
    let savedClaim
    await withCommitLock(runDir, async (claim) => {
      expect(claim).toBeTruthy()
      savedClaim = claim
      await withCommitLock(runDir, async (nestedClaim) => {
        expect(nestedClaim).toBe(claim)
      }, { claim })
    })
    await expect(withCommitLock(runDir, async () => {}, { claim: savedClaim }))
      .rejects.toThrow('COMMIT_CLAIM_EXPIRED')
  })
})
