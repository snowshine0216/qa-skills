import { join } from 'node:path'

export const REBUILD_LOCK_NAME = '.rebuild.lock'
export const REBUILD_LOCK_PID_NAME = 'pid'
export const MAX_REBUILD_LOCK_ACQUIRE_ATTEMPTS = 2

export const rebuildLockPath = (outputDir) => join(outputDir, REBUILD_LOCK_NAME)
const lockPidPath = (lockPath) => join(lockPath, REBUILD_LOCK_PID_NAME)
const inProgressError = () => new Error('Source rebuild already in progress')

export function isProcessAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function readLockPid(lockPath, readFile) {
  try {
    const pid = Number.parseInt(String(await readFile(lockPidPath(lockPath), 'utf8')).trim(), 10)
    return Number.isInteger(pid) && pid > 0 ? pid : null
  } catch {
    return null
  }
}

async function removeLockDir(lockPath, rm) {
  await rm(lockPath, { recursive: true, force: true })
}

async function claimExclusiveLock(lockPath, deps) {
  await deps.mkdir(lockPath)
  try {
    await deps.writeFile(lockPidPath(lockPath), `${deps.pid ?? process.pid}\n`, 'utf8')
    return lockPath
  } catch (error) {
    await removeLockDir(lockPath, deps.rm)
    throw error
  }
}

async function reclaimStaleLock({ lockPath, deps, attempt }) {
  const holderPid = await readLockPid(lockPath, deps.readFile)
  const alive = deps.isProcessAlive ?? isProcessAlive
  if (holderPid != null && alive(holderPid)) throw inProgressError()
  if (attempt + 1 >= MAX_REBUILD_LOCK_ACQUIRE_ATTEMPTS) throw inProgressError()
  await removeLockDir(lockPath, deps.rm)
}

export async function acquireRebuildLock({ outputDir, deps, attempt = 0 }) {
  await deps.mkdir(outputDir, { recursive: true })
  const lockPath = rebuildLockPath(outputDir)
  try {
    return await claimExclusiveLock(lockPath, deps)
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    await reclaimStaleLock({ lockPath, deps, attempt })
    return acquireRebuildLock({ outputDir, deps, attempt: attempt + 1 })
  }
}

export async function withRebuildLock({ outputDir, deps, run }) {
  const lockPath = await acquireRebuildLock({ outputDir, deps })
  try {
    return await run()
  } finally {
    await removeLockDir(lockPath, deps.rm)
  }
}
