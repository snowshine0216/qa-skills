import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { loadNodeSqlite } from './nodeSqlite.mjs'

const execute = promisify(execFile)
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
export const SUPPORTED_NODE_ENGINE = '>=22.13 <23 || >=23.4'
const sqliteAvailable = version => {
  const [major, minor] = version.split('.').map(Number)
  return major > 23 || (major === 23 && minor >= 4) || (major === 22 && minor >= 13)
}

export const assertSqliteRuntime = (version = process.versions.node) => {
  if (!sqliteAvailable(version)) {
    throw new Error(`DURABLE_MUTEX_NODE_VERSION_UNSUPPORTED: Node ${version}; require Node ${SUPPORTED_NODE_ENGINE}`)
  }
}

const loadSqlite = () => {
  assertSqliteRuntime()
  return loadNodeSqlite()
}

const busy = error => error?.code === 'ERR_SQLITE_ERROR' && /busy|locked/i.test(`${error.message} ${error.errstr}`)
const processStart = async pid => {
  try {
    const { stdout } = await execute('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { timeout: 4_000 })
    return stdout.trim() || null
  } catch { return null }
}
const SELF_PROCESS_START = processStart(process.pid)

const openDatabase = path => {
  const { DatabaseSync } = loadSqlite()
  const database = new DatabaseSync(path, { timeout: 0 })
  database.exec('PRAGMA synchronous = FULL')
  return database
}

const initialize = async (path, attempts, retryMs, afterBlocked) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let database
    try {
      database = openDatabase(path)
      database.exec('CREATE TABLE IF NOT EXISTS mutex_owner (operation_id TEXT PRIMARY KEY, operation_type TEXT NOT NULL, host TEXT NOT NULL, pid INTEGER NOT NULL, process_start TEXT NOT NULL, acquired_at TEXT NOT NULL)')
      return database
    } catch (error) {
      database?.close()
      if (!busy(error) || attempt === attempts - 1) throw error
      await afterBlocked(error)
      await delay(retryMs)
    }
  }
}

const begin = async (database, attempts, retryMs, busyMessage, afterBlocked) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try { database.exec('BEGIN IMMEDIATE'); return } catch (error) {
      if (!busy(error) || attempt === attempts - 1) {
        if (busy(error)) throw new Error(busyMessage, { cause: error })
        throw error
      }
      await afterBlocked(error)
      await delay(retryMs)
    }
  }
}

const rollback = database => {
  try { database.exec('ROLLBACK') } catch (error) {
    if (!/no transaction is active/i.test(error.message)) throw error
  }
}

const commit = async (database, attempts, retryMs) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try { database.exec('COMMIT'); return } catch (error) {
      // SQLITE_BUSY leaves COMMIT's transaction active; retry without replaying the operation.
      if (error?.code !== 'ERR_SQLITE_ERROR' || error.errcode !== 5 || attempt === attempts - 1) throw error
      await delay(retryMs)
    }
  }
}

export function createProcessMutex(root, name, {
  now = () => new Date().toISOString(), host = hostname(), pid = process.pid,
  readProcessStart = processStart, processStart: processStartOverride,
  lockAttempts = 500, retryMs = 10, busyLabel = name,
  operationType = `${name}.append`, beforeAcquireAttempt = async () => {},
  afterAcquireBlocked = async () => {}, afterAcquire = async () => {},
} = {}) {
  const path = join(root, `.${name}.mutex.sqlite`)
  const run = async operation => {
    await mkdir(root, { recursive: true })
    const identityReader = processStartOverride ?? readProcessStart
    const startedAt = pid === process.pid && identityReader === processStart
      ? await SELF_PROCESS_START
      : await identityReader(pid)
    if (!startedAt) throw new Error(`${name} process start identity is unavailable`)
    const owner = Object.freeze({
      operation_id: randomUUID(), operation_type: operationType,
      host, pid, process_start: startedAt, acquired_at: now(),
    })
    await beforeAcquireAttempt(owner)
    const database = await initialize(path, lockAttempts, retryMs, error => afterAcquireBlocked({ owner, error }))
    try {
      await begin(database, lockAttempts, retryMs, `${busyLabel} is busy`, error => afterAcquireBlocked({ owner, error }))
      database.prepare('DELETE FROM mutex_owner').run()
      database.prepare('INSERT INTO mutex_owner VALUES (?, ?, ?, ?, ?, ?)').run(
        owner.operation_id, owner.operation_type, owner.host, owner.pid, owner.process_start, owner.acquired_at,
      )
      const assertOwned = () => {
        const current = database.prepare('SELECT operation_id FROM mutex_owner').get()
        if (current?.operation_id !== owner.operation_id) throw new Error(`${name} ownership fence is invalid`)
      }
      await afterAcquire(owner)
      const result = await operation({ owner, assertOwned })
      database.prepare('DELETE FROM mutex_owner').run()
      await commit(database, lockAttempts, retryMs)
      return result
    } catch (error) {
      rollback(database)
      throw error
    } finally { database.close() }
  }
  return Object.freeze({ path, run })
}
