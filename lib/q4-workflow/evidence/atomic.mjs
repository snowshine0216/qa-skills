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

// T13-F2: the lock is a directory naming its owner (PID, host, time). A lock left by a killed writer is removed with a
// warning and acquiring is retried once: its PID is dead on this host, or its owner cannot be checked (another host,
// no or unreadable owner) and it is older than `staleAfterMs`. A live writer's lock is never broken: STORE_BUSY.
const DEFAULT_STALE_AFTER_MS = 10 * 60 * 1000
const OWNER_FILE = 'owner.json'

export function withStoreLock(root, operation, options = {}) {
  const path = root + '/.writer-lock'
  assertNoLinks(path)
  const policy = { staleAfterMs: DEFAULT_STALE_AFTER_MS, warn: message => process.stderr.write(message + '\n'), fault: () => {}, ...options }
  acquireLock(path, policy)
  try { return operation() } finally { rmSync(path, { recursive: true, force: true }) }
}

function acquireLock(path, policy) {
  if (tryLock(path)) return
  if (!breakStaleLock(path, policy)) throw new Error('STORE_BUSY')
  policy.fault('afterBreak', { path })
  if (!tryLock(path)) throw new Error('STORE_BUSY')
}

function tryLock(path) {
  try { mkdirSync(path) }
  catch (error) { if (error.code === 'EEXIST') return false; throw error }
  const owner = { pid: process.pid, hostname: hostname(), acquiredAt: new Date().toISOString() }
  try { writeFileSync(path + '/' + OWNER_FILE, JSON.stringify(owner), { mode: 0o600, flag: 'wx' }) }
  catch (error) { rmSync(path, { recursive: true, force: true }); throw error }
  return true
}

// Moves the lock aside before removing it, so two breakers never both remove it, and puts it back when what moved is
// not the lock judged stale (another writer took it meanwhile). True when the lock is gone and may be retried.
function breakStaleLock(path, policy) {
  const seen = readLock(path)
  if (!seen) return true
  const reason = staleReason(seen, policy.staleAfterMs)
  if (!reason) return false
  policy.fault('beforeBreak', { path })
  const aside = `${path}.${randomUUID()}.stale`
  try { renameSync(path, aside) }
  catch (error) { if (error.code === 'ENOENT') return true; throw error }
  if (readLock(aside)?.signature !== seen.signature) {
    restoreLock(aside, path)
    return false
  }
  rmSync(aside, { recursive: true, force: true })
  policy.warn(`stale lock removed (${reason}: ${describeOwner(seen.owner)})`)
  return true
}

// If yet another writer took the path meanwhile, the moved lock stays aside (never deleted) and this writer is busy.
function restoreLock(aside, path) {
  try { renameSync(aside, path) }
  catch (error) { if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error }
}

function readLock(path) {
  let stats
  try { stats = statSync(path) } catch (error) { if (error.code === 'ENOENT') return null; throw error }
  let raw = null
  try { raw = readFileSync(path + '/' + OWNER_FILE, 'utf8') } catch (error) { if (error.code !== 'ENOENT') throw error }
  return { owner: ownerOf(raw), stats, signature: `${stats.mtimeMs}:${raw}` }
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
  const ageMs = Date.now() - (Number.isFinite(since) ? since : stats.mtimeMs)
  return ageMs > staleAfterMs ? 'expired' : null
}

// Signal 0 checks existence only; EPERM means the process exists under another user.
function isAlive(pid) {
  try { process.kill(pid, 0); return true }
  catch (error) { return error.code !== 'ESRCH' }
}

const describeOwner = owner => (owner ? `pid ${owner.pid} on ${owner.hostname} since ${owner.acquiredAt ?? 'unknown'}` : 'owner unknown')
