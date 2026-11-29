// The collect snapshot for GET /api/refresh/progress (plan D4). I/O edge: reads
// <data dir>/collect-progress.json (collector/progress.mjs writes it). A missing or unreadable file is
// { state: 'idle' }; a `running` snapshot whose process has gone (killed collect) is `stale`.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROGRESS_FILE } from '../collector/progress.mjs'

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code === 'EPERM' // exists, owned by someone else
  }
}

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
  return snapshot.state === 'running' && !alive(snapshot.pid) ? { ...snapshot, state: 'stale' } : snapshot
}
