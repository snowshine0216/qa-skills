import { link, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { createHash, randomUUID } from 'node:crypto'
import { hostname as osHostname } from 'node:os'
import { basename, dirname, join } from 'node:path'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const localHostKey = createHash('sha256').update(osHostname()).digest('hex').slice(0, 12)
const ownerPrefix = (gatePath) => `${basename(gatePath)}.owner-`
const holderRecord = () => ({
  pid: process.pid, hostname: osHostname(), token: randomUUID(), acquired_at: Date.now(),
})
const ownerPath = (gatePath, holder) => [
  `${gatePath}.owner`, localHostKey, holder.pid, holder.token,
].join('-')

function timeoutError(gatePath, timeoutMs) {
  const error = new Error(`LOCK_TIMEOUT: could not acquire ${gatePath} within ${timeoutMs}ms`)
  error.code = 'LOCK_TIMEOUT'
  return error
}

function pidAlive(pid) {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}

function holderState(holder) {
  if (!holder || typeof holder.pid !== 'number' || typeof holder.token !== 'string') return 'stale'
  if (holder.hostname !== osHostname()) return 'live'
  return pidAlive(holder.pid) ? 'live' : 'stale'
}

function pathOwnerState(path) {
  const match = basename(path).match(/\.owner-([0-9a-f]{12})-(\d+)-([0-9a-f-]{36})$/)
  if (!match) return null
  if (match[1] !== localHostKey) return 'live'
  return pidAlive(Number(match[2])) ? 'live' : 'stale'
}

async function readHolder(path) {
  try {
    const raw = await readFile(path, 'utf8')
    return { raw, holder: JSON.parse(raw) }
  } catch (error) {
    if (error.code === 'ENOENT') return null
    if (error instanceof SyntaxError) return { raw: null, holder: null }
    throw error
  }
}

async function tombstones(gatePath) {
  const names = await readdir(dirname(gatePath)).catch((error) => {
    if (error.code === 'ENOENT') return []
    throw error
  })
  return names.filter((name) => name.startsWith(ownerPrefix(gatePath)))
    .sort().map((name) => join(dirname(gatePath), name))
}

async function tombstoneState(path) {
  const pathState = pathOwnerState(path)
  if (pathState) return pathState
  return holderState((await readHolder(path))?.holder)
}

async function removeIfOwned(path, token) {
  const current = await readHolder(path)
  if (current?.holder?.token !== token) return
  await unlink(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
}

async function runOwned(path, holder, operation) {
  try {
    return await operation()
  } finally {
    await removeIfOwned(path, holder.token)
  }
}

async function installFreshGate(gatePath, holder) {
  const preparedPath = ownerPath(gatePath, holder)
  let handle = await open(preparedPath, 'wx')
  try {
    await handle.writeFile(JSON.stringify(holder))
    await handle.close()
    handle = null
    await link(preparedPath, gatePath)
  } catch (error) {
    throw error
  } finally {
    await handle?.close().catch(() => {})
    await unlink(preparedPath).catch((error) => {
      if (error.code !== 'ENOENT') throw error
    })
  }
}

async function restoreMovedGate(gatePath, movedPath) {
  while (await readHolder(gatePath)) await sleep(2)
  await rename(movedPath, gatePath).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
}

async function reclaimReusableGate(gatePath, observed, holder, hook, beforeStamp) {
  if (holderState(observed?.holder) === 'live') return null
  await hook?.({ gatePath, holder: observed?.holder })
  const movedPath = ownerPath(gatePath, holder)
  try {
    await rename(gatePath, movedPath)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  const moved = await readHolder(movedPath)
  if (moved?.raw !== observed?.raw || holderState(moved?.holder) === 'live') {
    await restoreMovedGate(gatePath, movedPath)
    return null
  }
  await beforeStamp?.({ gatePath: movedPath, holder: moved?.holder })
  await writeFile(movedPath, JSON.stringify(holder))
  return movedPath
}

async function reclaimUniqueTombstone(gatePath, path, holder, hook, beforeStamp) {
  const observed = await readHolder(path)
  if (await tombstoneState(path) === 'live') return null
  await hook?.({ gatePath: path, holder: observed?.holder })
  const movedPath = ownerPath(gatePath, holder)
  try {
    await rename(path, movedPath)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  const moved = await readHolder(movedPath)
  if (moved?.raw !== observed?.raw || holderState(moved?.holder) === 'live') {
    await restoreMovedGate(path, movedPath)
    return null
  }
  await beforeStamp?.({ gatePath: movedPath, holder: moved?.holder })
  await writeFile(movedPath, JSON.stringify(holder))
  return movedPath
}

async function tryAcquire(gatePath, holder, hook, beforeStamp) {
  const owners = await tombstones(gatePath)
  for (const path of owners) {
    if (await tombstoneState(path) === 'live') return null
  }
  if (owners.length > 0) {
    return reclaimUniqueTombstone(gatePath, owners[0], holder, hook, beforeStamp)
  }
  try {
    await installFreshGate(gatePath, holder)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    return reclaimReusableGate(gatePath, await readHolder(gatePath), holder, hook, beforeStamp)
  }
  if ((await tombstones(gatePath)).length === 0) return gatePath
  await removeIfOwned(gatePath, holder.token)
  return null
}

export async function withNamedLockGate(lockPath, operation, {
  retryMs, timeoutMs, _afterGateStaleDecision, _beforeGateStamp,
}) {
  const gatePath = `${lockPath}.reclaim`
  const deadline = Date.now() + timeoutMs
  const holder = holderRecord()
  while (true) {
    const ownedPath = await tryAcquire(
      gatePath, holder, _afterGateStaleDecision, _beforeGateStamp,
    )
    if (ownedPath) return runOwned(ownedPath, holder, operation)
    if (Date.now() > deadline) throw timeoutError(gatePath, timeoutMs)
    await sleep(retryMs)
  }
}
