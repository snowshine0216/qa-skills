// The only production API for reading and writing the v2 shard store.
// Every operation runs under the environment lock and recovers before it reads,
// except readInventory's absent-directory fast path (see below).
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { INVENTORY_CATEGORIES, SHARD_FILES } from './inventoryLayout.mjs'
import { environmentDirectory, inventoryDirectory, buildSnapshot, readInventoryDirectory, writeStagingSnapshot } from './inventoryStore.mjs'
import { promoteStaging, recoverInventoryState } from './inventoryRecovery.mjs'
import { rebuildFromShards } from './inventoryRebuild.mjs'
import { withInventoryLock } from './inventoryLock.mjs'
import { inventoryError } from './inventoryErrors.mjs'

const SNAPSHOT_FILES = Object.freeze([
  ['metadata', 'metadata.json'],
  ...INVENTORY_CATEGORIES.map((category) => [category, SHARD_FILES[category]]),
])

const loadCurrent = async (repoRoot, envId, state, seed) => (
  state.status === 'missing' ? structuredClone(seed) : readInventoryDirectory(inventoryDirectory(repoRoot, envId))
)

// A writer's first act is creating the environment directory via the lock's own mkdir,
// so an absent directory means no writer has ever run for this env — the seed is the
// correct read with no lock (and thus no mkdir/lock-file side effect) required.
//
// Genuine absence is ENOENT or ENOTDIR (an ancestor path component isn't a directory) — both
// collapse to `false`. Any other stat() failure (EACCES, EIO, ...) is a real fault on a
// possibly-populated environment and must propagate rather than be read as "no inventory yet",
// which would otherwise degrade a caller to an empty seed and mask existing data as absent.
async function environmentDirectoryExists(dir) {
  try {
    return (await stat(dir)).isDirectory()
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false
    throw inventoryError('INVENTORY_ACCESS_FAILED', `could not check directory ${dir}`, { path: dir }, { cause: err })
  }
}

// Byte-for-byte comparison of the six active files against the canonical rendering of
// `desired`. A genuinely absent file (ENOENT) means the active snapshot cannot be identical;
// any other read failure (EACCES, EIO, ...) is a real fault and must propagate, never be
// conflated with "differs" — the caller would otherwise report the misleading
// INVENTORY_ALREADY_EXISTS instead of the true error.
export async function activeSnapshotEquals(repoRoot, envId, desired) {
  const directory = inventoryDirectory(repoRoot, envId)
  const { bytes } = buildSnapshot(desired)
  const comparisons = await Promise.all(SNAPSHOT_FILES.map(async ([key, file]) => {
    const actual = await readFile(join(directory, file), 'utf8').catch((err) => {
      if (err.code === 'ENOENT') return null
      throw err
    })
    return actual === bytes[key]
  }))
  return comparisons.every(Boolean)
}

export async function readInventory(repoRoot, envId, seed) {
  const dir = environmentDirectory(repoRoot, envId)
  if (!(await environmentDirectoryExists(dir))) return structuredClone(seed)
  return withInventoryLock(dir, async () => {
    const state = await recoverInventoryState(repoRoot, envId)
    return loadCurrent(repoRoot, envId, state, seed)
  })
}

export async function updateInventory(repoRoot, envId, seed, transform, options = {}) {
  return withInventoryLock(environmentDirectory(repoRoot, envId), async () => {
    const state = await recoverInventoryState(repoRoot, envId)
    const current = await loadCurrent(repoRoot, envId, state, seed)
    const next = await transform(current)
    const staging = await writeStagingSnapshot(repoRoot, envId, next)
    await promoteStaging(repoRoot, envId, staging, options)
    return next
  })
}

export async function initializeInventory(repoRoot, envId, desired, options = {}) {
  return withInventoryLock(environmentDirectory(repoRoot, envId), async () => {
    const state = await recoverInventoryState(repoRoot, envId)
    if (state.status === 'missing') {
      await promoteStaging(repoRoot, envId, await writeStagingSnapshot(repoRoot, envId, desired), options)
      return { created: true, identical: false }
    }
    if (await activeSnapshotEquals(repoRoot, envId, desired)) return { created: false, identical: true }
    throw inventoryError('INVENTORY_ALREADY_EXISTS', `different v2 inventory exists for ${envId}`, { envId })
  })
}

// The repair path. It is a production write, so it takes the lock like everything else here,
// but it is the one operation that does NOT run recovery first: recovery throws on an invalid
// active directory before any write logic runs, and that state is exactly what it repairs.
export async function rebuildInventory(repoRoot, envId, options = {}) {
  return withInventoryLock(environmentDirectory(repoRoot, envId), () => rebuildFromShards(repoRoot, envId, options))
}
