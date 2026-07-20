// Advisory O_EXCL file lock for the shared inventory snapshot.
// Keyed on the environment directory, so the lock file sits beside the active
// inventory/ directory rather than inside it and is never mistaken for shard content.
// Designed for the inventory skill only — do NOT import from qa-browser-test.
import { open, readFile, stat, unlink, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const LOCK_FILE = '.inventory.lock'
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
  let fh = null

  while (fh === null) {
    let acquiredFd = null
    try {
      acquiredFd = await open(lockPath, 'wx')
      await acquiredFd.writeFile(JSON.stringify({ pid: process.pid, ts: Date.now() }))
      fh = acquiredFd
      acquiredFd = null
    } catch (err) {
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

  try {
    return await fn()
  } finally {
    try { await fh.close() } catch { /* best effort */ }
    try { await unlink(lockPath) } catch { /* best effort */ }
  }
}
