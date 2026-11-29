// The collect snapshot for GET /api/refresh/progress (plan D4). I/O edge: reads
// <data dir>/collect-progress.json (collector/progress.mjs writes it). A missing or unreadable file is
// { state: 'idle' }; a `running` snapshot whose process has gone (killed collect) is `stale`, and so is one
// whose pid now belongs to another process (its start time differs from the one the collect recorded).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROGRESS_FILE } from '../collector/progress.mjs'
import { processStartOf } from '../collector/processStart.mjs'

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM' // exists, owned by someone else
  }
}

// A snapshot without processStart (written before it was recorded) falls back to the pid alone.
const sameProcess = (snapshot) =>
  alive(snapshot.pid) && (!snapshot.processStart || processStartOf(snapshot.pid) === snapshot.processStart)

const readSnapshot = (path) => {
  try {
    const body = JSON.parse(readFileSync(path, 'utf8'))
    return body && typeof body.state === 'string' ? body : null
  } catch {
    return null
  }
}

export const readRefreshProgress = (dataDir) => {
  const snapshot = readSnapshot(join(dataDir, PROGRESS_FILE))
  if (!snapshot) return { state: 'idle' }
  return snapshot.state === 'running' && !sameProcess(snapshot) ? { ...snapshot, state: 'stale' } : snapshot
}
