// Advisory O_EXCL file lock for the shared inventory snapshot.
// Keyed on the environment directory, so the lock file sits beside the active
// inventory/ directory rather than inside it and is never mistaken for shard content.
// Designed for the inventory skill only — do NOT import from qa-browser-test.
import { open, readFile, stat, unlink, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const LOCK_FILE = '.inventory.lock'
// A held lock rewrites its own payload this often (a third of the staleness window), so a
// legitimately slow hold is never guaranteed to be broken just for outliving DEFAULT_MAX_AGE_MS.
const REFRESH_DIVISOR = 3
const MIN_REFRESH_MS = 5
// Inventory writes are sub-second (load a small snapshot, merge in memory, stage and
// promote by directory rename), so a lock held longer than this is almost certainly an
// abandoned holder (e.g. a SIGKILLed writer). Keep it well above a legit hold but small
// enough that a crashed writer's lock recovers quickly instead of blocking others for
// minutes. A crashed writer's on-disk state is repaired by inventoryRecovery, not here.
export const DEFAULT_MAX_AGE_MS = 30 * 1000       // 30s — stale-lock recovery window
export const DEFAULT_RETRY_MS = 25
export const DEFAULT_TIMEOUT_MS = 60 * 1000       // 60s max wait (> max-age so a waiter can break a stale lock)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Best-effort: read the current lock holder for diagnostics. Never throws.
async function readHolder(lockPath) {
  try {
    const h = JSON.parse(await readFile(lockPath, 'utf8'))
    return ` (held by pid=${h?.pid ?? '?'}, ts=${h?.ts ? new Date(h.ts).toISOString() : '?'})`
  } catch { return '' }
}

async function isStale(lockPath, maxAgeMs) {
  try {
    const info = await stat(lockPath)
    if (Date.now() - info.mtimeMs > maxAgeMs) return true
    const holder = JSON.parse(await readFile(lockPath, 'utf8'))
    if (typeof holder?.ts === 'number' && Date.now() - holder.ts > maxAgeMs) return true
    return false
  } catch {
    return true  // can't read -> treat as stale/gone
  }
}

async function tryBreakStale(lockPath, maxAgeMs) {
  if (await isStale(lockPath, maxAgeMs)) {
    try { await unlink(lockPath) } catch { /* gone is fine */ }
  }
}

const lockPayload = (nonce) => JSON.stringify({ pid: process.pid, ts: Date.now(), nonce })

// Rewrite the payload THROUGH THE HELD DESCRIPTOR, never through the path. If another party
// has already stale-broken this lock and created its own file at lockPath, our descriptor
// now refers to the orphaned inode, so the refresh lands there instead of overwriting the
// successor's lock file. Refreshing bumps both the payload `ts` and the file mtime, which are
// the two things isStale() consults.
//
// This does NOT make a broken hold safe, and must not be described as such. Writing through
// the orphaned inode only stops us from scribbling on the successor's payload; mutual
// exclusion is already gone by then — we are still inside our critical section while the
// waiter that broke us is inside its own, and both can be part-way through promoteStaging's
// multi-step swap. What the refresh buys is that a hold has to stall for a full maxAgeMs
// WITHOUT the timer firing before it can be broken at all, which for this code means the
// event loop is blocked: every critical section here is `fs/promises` I/O, which yields, so
// the timer keeps running and the hold keeps its lock. We accept that residual risk rather
// than add out-of-process fencing — it costs a >30s synchronous stall to reach.
//
// Overwrite in place and only then trim: never truncate first. Readers (release's ownership
// check, and isStale) parse this file at arbitrary instants, and a truncate-then-write leaves
// a wide window where it reads as empty — which release scores as "not ours", leaking the
// lock file for a full max-age. Within one hold the payload length is invariant (fixed pid,
// fixed uuid nonce, 13-digit ms timestamp), so the trailing truncate is a steady-state no-op
// and exists only to stay correct if that ever stops holding.
async function refreshThroughHandle(fh, nonce) {
  const buffer = Buffer.from(lockPayload(nonce))
  await fh.write(buffer, 0, buffer.length, 0)
  await fh.truncate(buffer.length)
}

// Best-effort, but never silent: a refresh failure means the lock is going stale mid-hold with
// the anti-double-writer mechanism defeated, so the operator is warned by lock path. Never throw
// from the timer callback — an unhandled rejection here would be worse than a missed warning.
export function startRefreshTimer(fh, nonce, maxAgeMs, lockPath) {
  const intervalMs = Math.max(MIN_REFRESH_MS, Math.floor(maxAgeMs / REFRESH_DIVISOR))
  const timer = setInterval(() => {
    refreshThroughHandle(fh, nonce).catch((err) => {
      console.warn(`[inventory-lock] refresh failed for ${lockPath}: ${err.message}`)
    })
  }, intervalMs)
  timer.unref?.()  // a lock refresh must never hold the process open
  return timer
}

const holdsNonce = async (lockPath, nonce) => {
  try {
    return JSON.parse(await readFile(lockPath, 'utf8'))?.nonce === nonce
  } catch {
    return false  // absent or unreadable -> certainly not ours
  }
}

// Release only what we still own. An unconditional unlink here is a lock steal: if our lock
// was stale-broken and replaced, deleting the path evicts the *current* holder mid-critical-
// section and lets a third caller straight in — two writers inside promoteStaging's
// multi-step directory swap, and one merge silently lost to a bare ENOTEMPTY.
async function releaseLock(lockPath, fh, nonce) {
  const ours = await holdsNonce(lockPath, nonce)
  try { await fh.close() } catch { /* best effort */ }
  if (!ours) return
  try { await unlink(lockPath) } catch { /* best effort */ }
}

// Acquire an O_EXCL lock on `dir`, run `fn`, release in finally.
// A lock timeout surfaces as a non-fatal reason string when called from
// the Stage-5 hook (caller's responsibility), and throws LOCK_TIMEOUT
// for explicit callers that must handle it.
export async function withInventoryLock(dir, fn, {
  retryMs = DEFAULT_RETRY_MS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxAgeMs = DEFAULT_MAX_AGE_MS,
} = {}) {
  await mkdir(dir, { recursive: true })
  const lockPath = join(dir, LOCK_FILE)
  const deadline = Date.now() + timeoutMs
  // Identifies THIS hold on disk, so release can tell our own lock file from a successor's.
  const nonce = randomUUID()
  let fh = null

  while (fh === null) {
    let acquiredFd = null
    try {
      acquiredFd = await open(lockPath, 'wx')
      await acquiredFd.writeFile(lockPayload(nonce))
      fh = acquiredFd
      acquiredFd = null
    } catch (err) {
      // Unconditional unlink is safe on this path only: O_EXCL just created the file, so it
      // cannot yet be old enough for anyone to have stale-broken and replaced it.
      if (acquiredFd !== null) {
        try { await acquiredFd.close() } catch { /* best effort */ }
        try { await unlink(lockPath) } catch { /* best effort */ }
      }
      if (err.code === 'EEXIST') {
        if (Date.now() > deadline) {
          const holder = await readHolder(lockPath)
          const e = new Error(`LOCK_TIMEOUT: could not acquire inventory lock at ${lockPath} within ${timeoutMs}ms${holder}`)
          e.code = 'LOCK_TIMEOUT'
          throw e
        }
        await tryBreakStale(lockPath, maxAgeMs)
        await sleep(retryMs)
      } else {
        throw err
      }
    }
  }

  const refreshTimer = startRefreshTimer(fh, nonce, maxAgeMs, lockPath)
  try {
    return await fn()
  } finally {
    clearInterval(refreshTimer)
    await releaseLock(lockPath, fh, nonce)
  }
}
