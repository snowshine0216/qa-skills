import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeFileAtomicExclusive } from '../../../../../lib/json-io.mjs'

export function refreshLockPath(outputRoot) {
  return join(outputRoot, 'refresh.lock')
}

const lockBody = (pid = process.pid) => `${JSON.stringify({ pid }, null, 2)}\n`

export function isPidAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error.code === 'ESRCH') return false
    if (error.code === 'EPERM') return true
    throw error
  }
}

function lockedError() {
  return new Error('refresh locked: another refresh is in progress')
}

async function claim(path) {
  await writeFileAtomicExclusive(path, lockBody())
  return path
}

async function reclaimIfDead(path) {
  const existing = await readJson(path, null).catch(() => null)
  const pid = existing?.pid
  if (!Number.isInteger(pid) || isPidAlive(pid)) throw lockedError()
  await unlink(path)
}

export async function acquireRefreshLock(outputRoot) {
  const path = refreshLockPath(outputRoot)
  try {
    return await claim(path)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    await reclaimIfDead(path)
    try {
      return await claim(path)
    } catch (retryError) {
      if (retryError.code === 'EEXIST') throw lockedError()
      throw retryError
    }
  }
}

export async function releaseRefreshLock(outputRoot) {
  try {
    await unlink(refreshLockPath(outputRoot))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

export async function withRefreshLock(outputRoot, run) {
  await acquireRefreshLock(outputRoot)
  try {
    return await run()
  } finally {
    await releaseRefreshLock(outputRoot)
  }
}
