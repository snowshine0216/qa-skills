import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { digestBytes } from './codec.mjs'
import { assertNoLinks } from './safety.mjs'

// All filesystem effects are isolated here. A verified temporary document is
// atomically published; failure after publish restores the previous document.
export function publishAtomic(path, bytes, fault = () => {}) {
  const temporary = path + '.' + randomUUID() + '.pending'
  const previous = existsSync(path) ? readFileSync(path) : null
  let published = false
  try {
    assertNoLinks(path)
    writeFileSync(temporary, bytes, { mode: 0o600, flag: 'wx' })
    if (digestBytes(readFileSync(temporary)) !== digestBytes(bytes)) throw new Error('READBACK_FAILURE')
    fault('beforeCommit', { path: temporary })
    renameSync(temporary, path)
    published = true
    fault('readback', { path })
    const readback = readFileSync(path)
    if (digestBytes(readback) !== digestBytes(bytes)) throw new Error('READBACK_FAILURE')
    return digestBytes(readback)
  } catch (error) {
    if (published && previous) {
      writeFileSync(temporary, previous, { mode: 0o600 })
      renameSync(temporary, path)
    } else if (published) rmSync(path, { force: true })
    throw error
  } finally { rmSync(temporary, { force: true }) }
}

// T13-F2: the lock is a directory naming its owner (PID, host, time, random token). A lock left by a killed writer is
// removed with a warning and acquiring is retried once: its PID is dead on this host, or its owner cannot be checked
// (another host, no or unreadable owner) and its time is further than `staleAfterMs` from now. A live writer's lock is
// never broken: STORE_BUSY, with a warning naming the lock.
const DEFAULT_STALE_AFTER_MS = 10 * 60 * 1000
const BREAK_MUTEX_EXPIRES_MS = 30 * 1000
const OWNER_FILE = 'owner.json'

function takeStoreLock(root, options) {
  const path = root + '/.writer-lock'
  assertNoLinks(path)
  const policy = { staleAfterMs: DEFAULT_STALE_AFTER_MS, warn: message => process.stderr.write(message + '\n'), fault: () => {}, ...options }
  const token = randomUUID()
  acquireLock(path, token, policy)
  return () => releaseLock(path, token)
}

export function withStoreLock(root, operation, options = {}) {
  const release = takeStoreLock(root, options)
  try { return operation() } finally { release() }
}

export async function withStoreLockAsync(root, operation, options = {}) {
  const release = takeStoreLock(root, options)
  try { return await operation() } finally { release() }
}

function acquireLock(path, token, policy) {
  if (tryLock(path, token, policy)) return
  if (breakStaleLock(path, policy)) {
    policy.fault('afterBreak', { path })
    if (tryLock(path, token, policy)) return
  }
  throw storeBusy(path, policy)
}

function tryLock(path, token, policy) {
  try { mkdirSync(path) }
  catch (error) { if (error.code === 'EEXIST') return false; throw error }
  policy.fault('lockCreated', { path })
  const owner = { pid: process.pid, hostname: hostname(), acquiredAt: new Date().toISOString(), token }
  try { writeFileSync(ownerFileOf(path), JSON.stringify(owner), { mode: 0o600, flag: 'wx' }) }
  catch (error) { rmSync(path, { recursive: true, force: true }); throw error }
  return true
}

// Only a lock still carrying this writer's token is removed, so a lock another writer holds by now is left alone.
function releaseLock(path, token) {
  if (readLock(path)?.owner?.token === token) rmSync(path, { recursive: true, force: true })
}

function storeBusy(path, policy) {
  policy.warn(`store busy: ${path} is held (${describeOwner(readLock(path)?.owner)})`)
  return Object.assign(new Error('STORE_BUSY'), { lockPath: path })
}

// True when the lock is gone and acquiring may be retried. Breakers take turns under the break mutex, and under it
// the lock is removed only while it is still the one judged stale, so a lock taken meanwhile is never moved.
function breakStaleLock(path, policy) {
  policy.fault('lockBusy', { path })
  const seen = readLock(path)
  if (!seen) return true
  const reason = staleReason(seen, policy.staleAfterMs)
  if (!reason) return false
  policy.fault('beforeBreak', { path })
  return withBreakMutex(path + '.break', () => removeIfUnchanged(path, seen, reason, policy))
}

function removeIfUnchanged(path, seen, reason, policy) {
  const current = readLock(path)
  if (!current) return true
  if (current.signature !== seen.signature) return false
  const aside = `${path}.${randomUUID()}.stale`
  renameSync(path, aside)
  rmSync(aside, { recursive: true, force: true })
  policy.warn(`stale lock removed (${reason}: ${describeOwner(seen.owner)})`)
  return true
}

// The break mutex is never waited for: while another breaker holds it, this writer is busy. A break takes
// milliseconds, so a mutex left by a breaker killed mid-break expires after BREAK_MUTEX_EXPIRES_MS.
function withBreakMutex(mutex, action) {
  if (!takeBreakMutex(mutex)) return false
  try { return action() } finally { rmSync(mutex, { recursive: true, force: true }) }
}

function takeBreakMutex(mutex) {
  if (makeDirectory(mutex)) return true
  const stats = statOrNull(mutex)
  if (stats && !isStaleTime(stats.mtimeMs, BREAK_MUTEX_EXPIRES_MS)) return false
  rmSync(mutex, { recursive: true, force: true })
  return makeDirectory(mutex)
}

function makeDirectory(path) {
  try { mkdirSync(path); return true }
  catch (error) { if (error.code === 'EEXIST') return false; throw error }
}

function readLock(path) {
  const stats = statOrNull(path)
  if (!stats) return null
  const raw = readOwnerFile(path)
  return { owner: ownerOf(raw), stats, signature: `${stats.ino}:${stats.mtimeMs}:${raw}` }
}

function statOrNull(path) {
  try { return statSync(path) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

// Any failure to read the owner file (missing, unreadable, no permission) leaves the owner unknown: the age rule decides.
function readOwnerFile(path) {
  try { return readFileSync(ownerFileOf(path), 'utf8') } catch { return null }
}

function ownerOf(raw) {
  try {
    const owner = JSON.parse(raw)
    return Number.isInteger(owner?.pid) && owner.pid > 0 && typeof owner.hostname === 'string' ? owner : null
  } catch { return null }
}

function staleReason({ owner, stats }, staleAfterMs) {
  if (owner?.hostname === hostname()) return isAlive(owner.pid) ? null : 'dead-pid'
  const since = Date.parse(owner?.acquiredAt ?? '')
  return isStaleTime(Number.isFinite(since) ? since : stats.mtimeMs, staleAfterMs) ? 'expired' : null
}

// A time further than the limit in the future cannot be trusted any more than one further in the past, so both
// count as expired; a smaller clock difference between hosts does not.
const isStaleTime = (timeMs, limitMs) => Math.abs(Date.now() - timeMs) > limitMs

// Signal 0 checks existence only; EPERM means the process exists under another user.
function isAlive(pid) {
  try { process.kill(pid, 0); return true }
  catch (error) { return error.code !== 'ESRCH' }
}

const ownerFileOf = path => path + '/' + OWNER_FILE
const describeOwner = owner => (owner ? `pid ${owner.pid} on ${owner.hostname} since ${owner.acquiredAt ?? 'unknown'}` : 'owner unknown')
