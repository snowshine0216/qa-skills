import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { link, mkdir, open, readFile, unlink } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createProcessMutex } from '../../../lib/processMutex.mjs'

const execute = promisify(execFile)
const processStart = async pid => {
  if (!Number.isSafeInteger(pid) || pid < 1) return null
  try {
    const { stdout } = await execute('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { timeout: 4_000 })
    return stdout.trim() || null
  } catch { return null }
}
const processIsAlive = pid => {
  if (!Number.isSafeInteger(pid) || pid < 1) return false
  try { process.kill(pid, 0); return true } catch (error) {
    if (error.code === 'ESRCH') return false
    if (error.code === 'EPERM') return true
    return null
  }
}
const validOwner = owner => owner && typeof owner === 'object' && !Array.isArray(owner)
  && Number.isSafeInteger(owner.pid) && owner.pid > 0
  && typeof owner.token === 'string' && owner.token.length > 0
const readOwner = async path => {
  try {
    const owner = JSON.parse(await readFile(path, 'utf8'))
    return validOwner(owner)
      ? Object.freeze({ owner, malformed: false })
      : Object.freeze({ owner: null, malformed: true })
  } catch (error) {
    if (error.code === 'ENOENT') return Object.freeze({ owner: null, malformed: false })
    if (error instanceof SyntaxError) return Object.freeze({ owner: null, malformed: true })
    throw error
  }
}
const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
}
const removeIfPresent = async path => {
  try { await unlink(path); return true } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export class OperationLockBusyError extends Error {
  constructor(owner) {
    super(`An active sync already exists: ${owner?.operation_id ?? owner?.run_id ?? 'unknown'}`)
    this.owner = owner ?? null
  }
}

export function createSyncOperationLock({
  syncRoot, now = () => new Date().toISOString(), host = hostname(), pid = process.pid,
  readProcessStart = processStart, processStart: ownerProcessStart,
  processIsAlive: isAlive = processIsAlive, fenceOptions = {},
  afterOwnerRead = async () => {}, afterTemporaryWritten = async () => {},
} = {}) {
  const path = join(syncRoot, 'operation.lock')
  const fence = createProcessMutex(syncRoot, 'operation-lock-file', {
    operationType: 'operation-lock.mutate', busyLabel: 'Operation lock file fence',
    ...fenceOptions,
  })
  const ownerIdentity = async () => ownerProcessStart ?? await readProcessStart(pid)
  const classifyOwner = async owner => {
    const legacy = owner.schema_version === 1 || !owner.host || !owner.process_start
    if (!legacy && owner.host !== host) return 'unverifiable'
    const observed = await readProcessStart(owner.pid)
    if (legacy) {
      if (observed) return 'unverifiable'
      return await isAlive(owner.pid) === false ? 'stale' : 'unverifiable'
    }
    if (observed) return observed === owner.process_start ? 'live' : 'stale'
    return await isAlive(owner.pid) === false ? 'stale' : 'unverifiable'
  }
  const inspectUnsafe = async () => {
    const record = await readOwner(path)
    if (record.malformed) return Object.freeze({ owner: null, state: 'unverifiable', malformed: true })
    if (!record.owner) return Object.freeze({ owner: null, state: 'absent' })
    return Object.freeze({ owner: record.owner, state: await classifyOwner(record.owner) })
  }
  const removeOwnedUnsafe = async (owner, purpose) => {
    const first = await readOwner(path)
    if (first.malformed || first.owner?.token !== owner?.token) return false
    await afterOwnerRead({ purpose, owner, current: first.owner })
    const current = await readOwner(path)
    if (current.malformed || current.owner?.token !== owner?.token) return false
    await unlink(path)
    await syncDirectory(syncRoot)
    return true
  }
  const publishClaimUnsafe = async owner => {
    const temporaryPath = join(syncRoot, `.operation.lock.${owner.token}.tmp`)
    const handle = await open(temporaryPath, 'wx', 0o600)
    try {
      await handle.writeFile(`${JSON.stringify(owner, null, 2)}\n`)
      await handle.sync()
    } finally { await handle.close() }
    try {
      await afterTemporaryWritten({ owner, path, temporaryPath })
      await link(temporaryPath, path)
      await syncDirectory(syncRoot)
    } finally {
      if (await removeIfPresent(temporaryPath)) await syncDirectory(syncRoot)
    }
  }
  const reclaimUnsafe = async () => {
    const status = await inspectUnsafe()
    if (status.state !== 'stale') return status
    const reclaimed = await removeOwnedUnsafe(status.owner, 'reclaim')
    return reclaimed
      ? Object.freeze({ ...status, reclaimed: true })
      : Object.freeze({ ...await inspectUnsafe(), reclaimed: false })
  }
  const inspect = () => fence.run(inspectUnsafe)
  const reclaimStale = () => fence.run(reclaimUnsafe)
  const acquire = async ({ runId, mode, operation }) => {
    await mkdir(syncRoot, { recursive: true })
    const started = await ownerIdentity()
    if (!started) throw new Error('Operation lock process start identity is unavailable')
    const owner = Object.freeze({
      schema_version: 2,
      operation_id: runId,
      operation_type: operation ?? 'sync',
      run_id: runId,
      mode,
      host,
      pid,
      process_start: started,
      token: randomUUID(),
      acquired_at: now(),
    })
    await fence.run(async () => {
      try { await publishClaimUnsafe(owner); return } catch (error) {
        if (error.code !== 'EEXIST') throw error
      }
      const status = await reclaimUnsafe()
      if (!status.reclaimed) throw new OperationLockBusyError(status.owner)
      try { await publishClaimUnsafe(owner) } catch (error) {
        if (error.code === 'EEXIST') throw new OperationLockBusyError((await inspectUnsafe()).owner)
        throw error
      }
    })
    return Object.freeze({
      owner,
      release: () => fence.run(() => removeOwnedUnsafe(owner, 'release')),
    })
  }
  return Object.freeze({
    acquire,
    inspect,
    reclaimStale,
    current: async () => (await inspect()).owner,
  })
}
