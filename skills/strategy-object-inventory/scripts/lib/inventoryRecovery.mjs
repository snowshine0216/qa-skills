// I/O boundary: crash recovery and directory-swap promotion for the v2 shard store.
// Every function here assumes the environment lock is already held by the caller.
import { readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { environmentDirectory, inventoryDirectory, readInventoryDirectory } from './inventoryStore.mjs'
import { inventoryError } from './inventoryErrors.mjs'

const ROLLBACK_DIRECTORY = '.inventory-rollback'
// Matches only names this repository generates: `.inventory-staging-<pid>-<uuid v4>`.
// Anything else in the environment directory is a user artifact and is never removed.
const STAGING_PATTERN = /^\.inventory-staging-\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const rollbackDirectory = (repoRoot, envId) => join(environmentDirectory(repoRoot, envId), ROLLBACK_DIRECTORY)
// A trailing UUID8 makes the name collision-proof: two quarantines of the same role from
// the same pid within one millisecond would otherwise target the same path, and `rename`
// onto a non-empty directory raises a bare ENOTEMPTY with no stable error code.
const quarantineDirectory = (repoRoot, envId, role) =>
  join(environmentDirectory(repoRoot, envId), `.inventory-invalid-${role}-${Date.now()}-${process.pid}-${randomUUID().slice(0, 8)}`)

export function selectRecoveryAction(activeState, rollbackState) {
  return {
    'valid:missing': 'use-active',
    'valid:valid': 'use-active-remove-rollback',
    'valid:invalid': 'use-active-quarantine-rollback',
    'missing:valid': 'restore-rollback',
    'invalid:valid': 'quarantine-active-restore-rollback',
    'missing:missing': 'missing',
    'invalid:missing': 'throw-active',
    'missing:invalid': 'throw-recovery',
    'invalid:invalid': 'throw-recovery',
  }[`${activeState}:${rollbackState}`]
}

// Genuine absence is ENOENT (nothing there) or ENOTDIR (an ancestor path component isn't a
// directory, so this exact path can never resolve to one) — both mean "no directory here" and
// collapse to `false`. Every other stat() failure (EACCES, EIO, ...) is a real fault: it must
// propagate as an InventoryStoreError naming the path, never be silently read as absence, since
// this same check gates readInventory's no-lock seed fast path and every classifyDirectory call
// the nine-state recovery matrix depends on.
async function directoryExists(path) {
  try {
    return (await stat(path)).isDirectory()
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false
    throw inventoryError('INVENTORY_ACCESS_FAILED', `could not check directory ${path}`, { path }, { cause: err })
  }
}

// A directory that is absent is `missing`; one that exists but fails v2 validation is
// `invalid` and carries the specific validation error for the caller's error precedence.
// Exported so the rebuild path can classify a leftover rollback by exactly these rules.
export async function classifyDirectory(path) {
  if (!(await directoryExists(path))) return { state: 'missing' }
  try {
    await readInventoryDirectory(path)
    return { state: 'valid' }
  } catch (error) {
    return { state: 'invalid', error }
  }
}

// Exported so every quarantine on disk — recovery's and rebuild's — carries the same
// `.inventory-invalid-<role>-*` name and the same never-deleted guarantee.
export async function quarantine(repoRoot, envId, role, source) {
  await rename(source, quarantineDirectory(repoRoot, envId, role))
}

// The rollback was already validated in place; re-validate after the rename so a failed
// restore surfaces as INVENTORY_RECOVERY_FAILED rather than a bare filesystem error.
async function restoreRollback(repoRoot, envId) {
  const active = inventoryDirectory(repoRoot, envId)
  try {
    await rename(rollbackDirectory(repoRoot, envId), active)
    await readInventoryDirectory(active)
  } catch (error) {
    throw inventoryError('INVENTORY_RECOVERY_FAILED', `could not restore rollback snapshot for ${envId}`, { envId, path: active }, { cause: error })
  }
}

function throwActive(active) {
  Object.assign(active.error, { recoveryAttempted: false })
  throw active.error
}

function throwRecovery(envId, active, rollback) {
  const error = inventoryError(
    'INVENTORY_RECOVERY_FAILED',
    `no valid inventory snapshot for ${envId}`,
    { envId, rollbackCause: rollback.error, recoveryAttempted: true },
    { cause: active.error },
  )
  throw error
}

async function applyRecoveryAction(action, { repoRoot, envId, active, rollback }) {
  if (action === 'use-active') return 'valid'
  if (action === 'missing') return 'missing'
  if (action === 'throw-active') throwActive(active)
  if (action === 'throw-recovery') throwRecovery(envId, active, rollback)
  if (action === 'use-active-remove-rollback') {
    await rm(rollbackDirectory(repoRoot, envId), { recursive: true, force: true })
    return 'valid'
  }
  if (action === 'use-active-quarantine-rollback') {
    await quarantine(repoRoot, envId, 'rollback', rollbackDirectory(repoRoot, envId))
    return 'valid'
  }
  if (action === 'quarantine-active-restore-rollback') {
    await quarantine(repoRoot, envId, 'active', inventoryDirectory(repoRoot, envId))
    await restoreRollback(repoRoot, envId)
    return 'valid'
  }
  if (action === 'restore-rollback') {
    await restoreRollback(repoRoot, envId)
    return 'valid'
  }
  throw inventoryError('INVENTORY_RECOVERY_FAILED', `unknown recovery action ${action}`, { envId, action })
}

// Abandoned pre-promotion artifacts. Safe to delete only because the lock is held, so no
// live writer can own one, and only after the active/rollback pair has resolved.
async function removeStagingSiblings(repoRoot, envId) {
  const directory = environmentDirectory(repoRoot, envId)
  const entries = await readdir(directory, { withFileTypes: true }).catch((err) => {
    if (err.code === 'ENOENT') return []
    throw err
  })
  const stale = entries.filter((entry) => entry.isDirectory() && STAGING_PATTERN.test(entry.name))
  await Promise.all(stale.map((entry) => rm(join(directory, entry.name), { recursive: true, force: true })))
}

export async function recoverInventoryState(repoRoot, envId) {
  const active = await classifyDirectory(inventoryDirectory(repoRoot, envId))
  const rollback = await classifyDirectory(rollbackDirectory(repoRoot, envId))
  const action = selectRecoveryAction(active.state, rollback.state)
  const status = await applyRecoveryAction(action, { repoRoot, envId, active, rollback })
  await removeStagingSiblings(repoRoot, envId)
  return { status }
}

// Directory-swap promotion. `onStep` is a test-only seam: throwing from it simulates a
// crash at that exact point, leaving a real on-disk state the next locked access recovers.
export async function promoteStaging(repoRoot, envId, staging, { onStep = () => {} } = {}) {
  const active = inventoryDirectory(repoRoot, envId)
  const rollback = rollbackDirectory(repoRoot, envId)
  const hadActive = await directoryExists(active)
  if (hadActive) {
    await rename(active, rollback)
    await onStep('active-renamed')
  }
  await rename(staging, active)
  await onStep('staging-renamed')
  await readInventoryDirectory(active)
  await onStep('active-validated')
  if (hadActive) {
    await rm(rollback, { recursive: true, force: true })
    await onStep('rollback-removed')
  }
}
