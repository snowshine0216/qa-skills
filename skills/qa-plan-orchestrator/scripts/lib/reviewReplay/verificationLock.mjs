import { randomUUID } from 'node:crypto'
import { lstat, readdir, rm } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { digest, jsonBytes, readJsonBytes, syncDirectory, writeBytesExclusiveDurable } from './io.mjs'
import { publishImmutableFiles, removeSafeArchiveFile, safeArchiveFileEntry, safeArchiveRoot } from './safeArchive.mjs'

const lockPath = (root) => join(root, '.verification.lock')
const legacyGuardPath = (root) => join(root, '.verification.lock.reclaim')
const TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function optionalStat(path) {
  try { return await lstat(path) } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

function processIsAlive(pid) {
  try { process.kill(pid, 0); return true } catch (error) {
    return error?.code !== 'ESRCH'
  }
}

function validOwner(value) {
  return value?.schema === 'qa-plan-review-verification-lock/v1'
    && Number.isInteger(value.pid) && typeof value.hostname === 'string' && TOKEN_RE.test(value.token)
}

async function existingLock(outputDir) {
  const path = lockPath(outputDir)
  const file = await optionalStat(path)
  if (!file) return null
  let loaded
  if (file.isDirectory()) {
    const legacy = join(path, 'owner.json')
    if (!(await optionalStat(legacy))) {
      throw new Error('VERIFICATION_LOCK_LEGACY_OWNERLESS: manual inspection and removal required')
    }
    try { loaded = await readJsonBytes(legacy, 'legacy verification lock owner') }
    catch (error) { throw new Error(`VERIFICATION_LOCK_CORRUPT: ${error.message}`) }
  } else if (file.isFile()) {
    try { loaded = await readJsonBytes(path, 'verification lock') }
    catch (error) { throw new Error(`VERIFICATION_LOCK_CORRUPT: ${error.message}`) }
  } else throw new Error('VERIFICATION_LOCK_CORRUPT: lock is neither a file nor a legacy directory')
  if (!validOwner(loaded.value)) throw new Error('VERIFICATION_LOCK_CORRUPT: owner metadata is invalid')
  return { owner: loaded.value, bytes: loaded.bytes, file, legacy: file.isDirectory() }
}

const ownerIsProvenDead = (owner) => owner.hostname === hostname() && !processIsAlive(owner.pid)

async function createAtomicLock(outputDir, owner) {
  await writeBytesExclusiveDurable(lockPath(outputDir), jsonBytes(owner))
  await syncDirectory(outputDir)
}

function quarantineProvenance(bytes, owner, kind) {
  return { schema: 'qa-plan-review-stale-lock/v1', kind,
    lock_sha256: digest(bytes), owner_token: owner.token, owner_pid: owner.pid, owner_hostname: owner.hostname,
  }
}

async function boundedCleanup(outputDir) {
  const root = await safeArchiveRoot(outputDir, '.verification-stale-locks')
  const names = await readdir(root)
  const locks = await Promise.all(names.filter((name) => name.endsWith('.lock')).map(async (name) => ({
    name, modified: (await safeArchiveFileEntry(root, name)).entry.mtimeMs,
  })))
  await Promise.all(locks.map(({ name }) => safeArchiveFileEntry(root, `${name}.provenance.json`, { optional: true })))
  const expired = locks.sort((a, b) => b.modified - a.modified).slice(32)
  for (const { name } of expired) {
    await removeSafeArchiveFile(root, name)
    await removeSafeArchiveFile(root, `${name}.provenance.json`)
  }
}

async function recoverLegacyGuard(outputDir) {
  const path = legacyGuardPath(outputDir)
  const file = await optionalStat(path)
  if (!file) return
  if (!file.isFile()) throw new Error('VERIFICATION_LEGACY_RECLAIM_CORRUPT: guard is not a file')
  let loaded
  try { loaded = await readJsonBytes(path, 'legacy verification reclaim guard') }
  catch (error) { throw new Error(`VERIFICATION_LEGACY_RECLAIM_CORRUPT: ${error.message}`) }
  if (!Number.isInteger(loaded.value?.pid) || !TOKEN_RE.test(loaded.value?.token)) {
    throw new Error('VERIFICATION_LEGACY_RECLAIM_CORRUPT: owner metadata is invalid')
  }
  if (processIsAlive(loaded.value.pid)) throw new Error(`VERIFICATION_LOCKED: legacy reclaim owned by pid ${loaded.value.pid}`)
  const name = `orphan-reclaim-${digest(loaded.bytes)}.lock`
  const owner = { ...loaded.value, hostname: hostname() }
  await publishImmutableFiles(outputDir, '.verification-stale-locks', [
    { path: name, bytes: loaded.bytes },
    { path: `${name}.provenance.json`, bytes: jsonBytes(quarantineProvenance(loaded.bytes, owner, 'legacy-reclaim')) },
  ])
  const current = await readJsonBytes(path, 'legacy verification reclaim guard')
  if (digest(current.bytes) !== digest(loaded.bytes)) throw new Error('VERIFICATION_LEGACY_RECLAIM_CHANGED')
  await rm(path, { force: true })
  await boundedCleanup(outputDir)
}

async function quarantineDeadLock(outputDir, current) {
  if (current.legacy) throw new Error('VERIFICATION_LOCK_LEGACY_DIRECTORY: manual inspection and removal required')
  const name = `${current.owner.token}-${digest(current.bytes)}.lock`
  await publishImmutableFiles(outputDir, '.verification-stale-locks', [
    { path: name, bytes: current.bytes },
    { path: `${name}.provenance.json`, bytes: jsonBytes(quarantineProvenance(current.bytes, current.owner, 'dead-main-lock')) },
  ])
  const latest = await existingLock(outputDir)
  if (!latest || latest.legacy || digest(latest.bytes) !== digest(current.bytes)) throw new Error('VERIFICATION_LOCK_CHANGED_DURING_RECLAIM')
  await rm(lockPath(outputDir), { force: true })
  await syncDirectory(outputDir)
  await boundedCleanup(outputDir)
}

async function acquireLock(outputDir) {
  await recoverLegacyGuard(outputDir)
  const owner = { schema: 'qa-plan-review-verification-lock/v1', pid: process.pid, hostname: hostname(),
    token: randomUUID(), started_at: new Date().toISOString() }
  try { await createAtomicLock(outputDir, owner) } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const current = await existingLock(outputDir)
    if (!current || !ownerIsProvenDead(current.owner)) {
      throw new Error(`VERIFICATION_LOCKED: owned by ${current?.owner?.hostname ?? 'unknown'}:${current?.owner?.pid ?? 'unknown'}`)
    }
    await quarantineDeadLock(outputDir, current)
    try { await createAtomicLock(outputDir, owner) } catch (retryError) {
      if (retryError?.code === 'EEXIST') throw new Error('VERIFICATION_LOCKED: another verifier won dead-lock reclaim')
      throw retryError
    }
  }
  return owner
}

async function releaseLock(outputDir, token) {
  const current = await existingLock(outputDir)
  if (!current || current.legacy || current.owner.token !== token) {
    throw new Error('VERIFICATION_LOCK_OWNERSHIP_LOST: refusing to remove another owner lock')
  }
  await rm(lockPath(outputDir), { force: true })
  await syncDirectory(outputDir)
}

async function withSerialization(outputDir, operation) {
  const { DatabaseSync } = loadNodeSqlite()
  const database = new DatabaseSync(join(outputDir, '.verification-lock.sqlite'), { timeout: 0 })
  database.exec('PRAGMA synchronous = FULL')
  try { database.exec('BEGIN IMMEDIATE') } catch (error) {
    database.close()
    if (/busy|locked/i.test(`${error.message} ${error.errstr}`)) throw new Error('VERIFICATION_LOCKED: serialization transaction is busy')
    throw error
  }
  try {
    const result = await operation()
    database.exec('COMMIT')
    return result
  } catch (error) {
    try { database.exec('ROLLBACK') } catch {}
    throw error
  } finally { database.close() }
}

export async function withVerificationLock(outputDir, operation) {
  return withSerialization(outputDir, async () => {
    const owner = await acquireLock(outputDir)
    try { return await operation() } finally { await releaseLock(outputDir, owner.token) }
  })
}
