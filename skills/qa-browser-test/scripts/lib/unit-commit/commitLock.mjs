// Single-writer inter-process lock for the run-dir commit path.
// Pure core: staleLockDecision. Shell: withCommitLock (O_EXCL create + retry + reclaim).
import { open, readFile, rename, stat, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { hostname as osHostname } from 'node:os'
import { join, resolve } from 'node:path'
import { withNamedLockGate } from './namedLockGate.mjs'

const LOCK_FILE = '.commit.lock'
const COMMIT_CLAIM = Symbol('commit-claim')

// F2 invariant: DEFAULT_MAX_AGE_MS MUST be >= the longest subprocess run inside the
// lock (runFindingsSync ceiling = SYNC_FINDINGS_TIMEOUT_MS = 30 * 60 * 1000 ms).
// We use 35 minutes (30 min sync + 5 min margin) to prevent a live healthy holder
// from being expired mid-sync and its lock stolen by a concurrent committer.
const SYNC_FINDINGS_TIMEOUT_MS = 30 * 60 * 1000  // mirror of findingsSyncRunner constant
const IN_LOCK_SUBPROCESS_MARGIN_MS = 5 * 60 * 1000
export const DEFAULT_MAX_AGE_MS = SYNC_FINDINGS_TIMEOUT_MS + IN_LOCK_SUBPROCESS_MARGIN_MS  // 35 min
export const DEFAULT_RETRY_MS = 25
export const DEFAULT_TIMEOUT_MS = SYNC_FINDINGS_TIMEOUT_MS + IN_LOCK_SUBPROCESS_MARGIN_MS  // 35 min

// Pure: given the current holder record + filesystem mtime + clock, decide whether
// the lock may be reclaimed. Never performs I/O.
//   - corrupt holder        → stale (corrupt)
//   - same host + dead pid   → stale (dead_pid)   [checked BEFORE age so genuine crashes
//                                                   are reclaimed immediately even when fresh]
//   - age > maxAgeMs         → stale (expired)
//   - otherwise              → held
export function staleLockDecision({
  holder, mtimeMs, now, hostname, isAlive, maxAgeMs = DEFAULT_MAX_AGE_MS,
  preserveLiveOwner = false,
}) {
  if (!holder || typeof holder.pid !== 'number') return { stale: true, reason: 'corrupt' }
  // F2: check same-host dead-pid BEFORE age so a genuinely dead same-host process is
  // reclaimed immediately regardless of mtime freshness (no stale-lock-denial window).
  if (holder.hostname === hostname) {
    if (!isAlive(holder.pid)) return { stale: true, reason: 'dead_pid' }
    if (preserveLiveOwner) return { stale: false, reason: 'held' }
  }
  if (now - mtimeMs > maxAgeMs) return { stale: true, reason: 'expired' }
  return { stale: false, reason: 'held' }
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function readHolder(lockPath) {
  try { return JSON.parse(await readFile(lockPath, 'utf8')) } catch { return null }
}

// F3: treat ENOENT as "gone" (benign — caller retries create); surface other errors
// so EACCES/EIO/EROFS on shared-FS run dirs are visible instead of silently spinning.
async function tryReclaim(lockPath, { maxAgeMs, preserveLiveOwner, _afterStaleDecision }) {
  let info
  try {
    info = await stat(lockPath)
  } catch (err) {
    if (err.code === 'ENOENT') return  // gone — caller will retry create
    console.warn(`[commitLock] tryReclaim: stat failed for ${lockPath} (${err.code}):`, err.message)
    throw err
  }
  const holder = await readHolder(lockPath)
  const decision = staleLockDecision({
    holder,
    mtimeMs: info.mtimeMs,
    now: Date.now(),
    hostname: osHostname(),
    isAlive: pidAlive,
    maxAgeMs,
    preserveLiveOwner,
  })
  if (decision.stale) {
    await _afterStaleDecision?.({ lockPath, holder, decision })
    try {
      await unlink(lockPath)
    } catch (err) {
      if (err.code !== 'ENOENT') {
        // F3: surface non-ENOENT unlink errors (EACCES, EIO, EROFS, etc.)
        console.warn(`[commitLock] tryReclaim: unlink failed for ${lockPath} (${err.code}):`, err.message)
        throw err
      }
      // ENOENT: someone else reclaimed concurrently — fine
    }
  }
}

// Shell: acquire the lock, run fn, release on success AND on throw (try/finally).
// Optional fault-injection for tests only: pass `_writeFileFault` (an Error) to simulate
// a non-EEXIST writeFile failure after O_EXCL create succeeds (verifies F1 cleanup).
async function acquireLock(lockPath, options) {
  const { retryMs, timeoutMs, maxAgeMs, preserveLiveOwner, _writeFileFault, _afterStaleDecision } = options
  const deadline = Date.now() + timeoutMs
  while (true) {
    const ownership = await withNamedLockGate(lockPath, async () => {
      let acquiredFd = null
      try {
        acquiredFd = await open(lockPath, 'wx')
        if (_writeFileFault) throw _writeFileFault
        const token = randomUUID()
        await acquiredFd.writeFile(JSON.stringify({
          pid: process.pid, hostname: osHostname(), acquired_at: Date.now(), token,
        }))
        return { fh: acquiredFd, token }
      } catch (err) {
      // F1: if open() succeeded but writeFile() threw a non-EEXIST error, close + unlink
      // the just-created lockfile before rethrowing — prevents a stranded lock.
        if (acquiredFd !== null) {
          try { await acquiredFd.close() } catch { /* best effort */ }
          try { await unlink(lockPath) } catch { /* best effort */ }
        }
        if (err.code !== 'EEXIST') throw err
        await tryReclaim(lockPath, { maxAgeMs, preserveLiveOwner, _afterStaleDecision })
        return null
      }
    }, { retryMs, timeoutMs })
    if (ownership) return ownership
    if (Date.now() > deadline) {
      const error = new Error(`LOCK_TIMEOUT: could not acquire ${lockPath} within ${timeoutMs}ms`)
      error.code = 'LOCK_TIMEOUT'
      throw error
    }
    await sleep(retryMs)
  }
}

async function releaseLock(lockPath, { fh, token }, gateOptions) {
  try {
    await fh.close()
  } catch (err) {
    console.warn(`[commitLock] finally: fh.close() failed for ${lockPath} (${err.code ?? err.message})`)
  }
  await withNamedLockGate(lockPath, async () => {
    const holder = await readHolder(lockPath)
    if (holder?.token !== token) return
    await gateOptions._afterReleaseOwnershipObserved?.({ lockPath, holder, token })
    const movedPath = `${lockPath}.release-${randomUUID()}`
    try {
      await rename(lockPath, movedPath)
      if ((await readHolder(movedPath))?.token !== token) {
        await rename(movedPath, lockPath)
        return
      }
      await unlink(movedPath)
    } catch (err) {
      console.warn(`[commitLock] finally: release failed for ${lockPath} (${err.code ?? err.message})`)
    }
  }, gateOptions)
}

export async function withNamedRunLock(runDir, lockFile, fn, {
  retryMs = DEFAULT_RETRY_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
  preserveLiveOwner = false,
  _writeFileFault = null,
  _afterStaleDecision,
  _afterReleaseOwnershipObserved,
} = {}) {
  const lockPath = join(runDir, lockFile)
  const ownership = await acquireLock(lockPath, {
    retryMs, timeoutMs, maxAgeMs, preserveLiveOwner, _writeFileFault, _afterStaleDecision,
  })
  try {
    return await fn()
  } finally {
    await releaseLock(lockPath, ownership, {
      retryMs, timeoutMs, _afterReleaseOwnershipObserved,
    })
  }
}

export function withCommitLock(runDir, fn, options = {}) {
  const canonicalRunDir = resolve(runDir)
  if (options.claim) {
    if (options.claim[COMMIT_CLAIM] !== true || options.claim.active !== true) {
      const error = new Error('COMMIT_CLAIM_EXPIRED: claim is not active')
      error.code = 'COMMIT_CLAIM_EXPIRED'
      return Promise.reject(error)
    }
    if (options.claim.runDir !== canonicalRunDir) {
      const error = new Error('COMMIT_CLAIM_WRONG_RUN: claim belongs to another run')
      error.code = 'COMMIT_CLAIM_WRONG_RUN'
      return Promise.reject(error)
    }
    return fn(options.claim)
  }
  return withNamedRunLock(runDir, LOCK_FILE, async () => {
    const claim = { [COMMIT_CLAIM]: true, active: true, runDir: canonicalRunDir,
      lock: LOCK_FILE, id: randomUUID() }
    try { return await fn(claim) } finally { claim.active = false }
  }, options)
}
