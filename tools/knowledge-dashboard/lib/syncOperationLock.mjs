import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { open, mkdir, readFile, unlink } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const execute = promisify(execFile)
const processStart = async pid => {
  if (!Number.isSafeInteger(pid) || pid < 1) return null
  try {
    const { stdout } = await execute('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { timeout: 4_000 })
    return stdout.trim() || null
  } catch { return null }
}
const readOwner = async path => {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}
const syncDirectory = async root => {
  const handle = await open(root, 'r')
  try { await handle.sync() } finally { await handle.close() }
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
} = {}) {
  const path = join(syncRoot, 'operation.lock')
  const ownerIdentity = async () => ownerProcessStart ?? await readProcessStart(pid)
  const inspect = async () => {
    const owner = await readOwner(path)
    if (!owner) return Object.freeze({ owner: null, state: 'absent' })
    if (owner.host !== host) return Object.freeze({ owner, state: 'unverifiable' })
    const observed = await readProcessStart(owner.pid)
    return Object.freeze({ owner, state: observed && observed === owner.process_start ? 'live' : 'stale' })
  }
  const removeOwned = async owner => {
    const current = await readOwner(path)
    if (current?.token !== owner?.token) return false
    await unlink(path)
    await syncDirectory(syncRoot)
    return true
  }
  const reclaimStale = async () => {
    const status = await inspect()
    if (status.state !== 'stale') return status
    const reclaimed = await removeOwned(status.owner)
    return reclaimed
      ? Object.freeze({ ...status, reclaimed: true })
      : Object.freeze({ ...await inspect(), reclaimed: false })
  }
  const acquire = async ({ runId, mode, operation }) => {
    await mkdir(syncRoot, { recursive: true })
    const started = await ownerIdentity()
    if (!started) throw new Error('Operation lock process start identity is unavailable')
    const token = randomUUID()
    const owner = Object.freeze({
      schema_version: 2,
      operation_id: runId,
      operation_type: operation ?? 'sync',
      run_id: runId,
      mode,
      host,
      pid,
      process_start: started,
      token,
      acquired_at: now(),
    })
    const claim = async () => {
      const handle = await open(path, 'wx', 0o600)
      try { await handle.writeFile(`${JSON.stringify(owner, null, 2)}\n`); await handle.sync() } finally { await handle.close() }
      await syncDirectory(syncRoot)
    }
    try { await claim() } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const status = await reclaimStale()
      if (!status.reclaimed) throw new OperationLockBusyError(status.owner)
      try { await claim() } catch (retryError) {
        if (retryError.code === 'EEXIST') throw new OperationLockBusyError((await inspect()).owner)
        throw retryError
      }
    }
    return Object.freeze({
      owner,
      release: async () => { await removeOwned(owner) },
    })
  }
  return Object.freeze({
    acquire,
    inspect,
    reclaimStale,
    current: async () => (await inspect()).owner,
  })
}
