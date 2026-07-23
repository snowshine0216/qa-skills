// I/O boundary: crash recovery and directory-swap promotion for the
// canonical object shard store (Task 7 of run-dir-sharding, ADR 0027
// decision 4). Every function here assumes the qa-browser-test commit lock
// (unit-commit/commitLock.mjs) is already held by the caller — this module
// does NOT acquire its own lock (plan-shared-context.md Global Constraints:
// "Use the existing unit commit lock for object mutations. Do not add an
// inventory-style second global lock.").
//
// Mirrors strategy-object-inventory's inventoryRecovery.mjs staged-
// promotion/quarantine mechanics (rename-based active+rollback swap, named
// quarantine directories, staging-sibling cleanup), with ONE deliberate
// divergence: inventory treats a simultaneously-valid active AND rollback as
// "promotion succeeded, cleanup didn't" and silently keeps active. This
// store instead treats that combination as AMBIGUOUS and fails closed when
// the two DIFFER — objects_to_create is the run's authoritative test-object
// ledger, and nothing on disk can distinguish "cleanup was merely
// interrupted after a real content change" from "two genuinely different
// valid snapshots ended up here" (see task-7-report.md for the full
// trade-off). The one case that IS unambiguous — active and rollback hold
// byte-identical content, i.e. a crash after promoting a genuine no-op
// update — self-heals by removing the redundant rollback, since there is
// nothing to adjudicate between two copies of the same snapshot. A plain
// (unlocked) readObjectsDirectory(active) is unaffected by any of this —
// only the next locked write can be blocked, and only on a genuine conflict.

import { randomUUID } from 'node:crypto'
import { readdir, rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readObjectsDirectory } from './objectsStore.mjs'
import { objectsError } from './objectsErrors.mjs'

const CANONICAL_DIRNAME = 'objects_to_create'
const ROLLBACK_DIRNAME = '.objects-rollback'
// Matches only names this repository generates: `.objects-staging-<pid>-<uuid v4>`.
// Anything else under runDir is a user/other-store artifact and is never removed.
const STAGING_PATTERN = /^\.objects-staging-\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export const canonicalObjectsDirectory = (runDir) => join(runDir, CANONICAL_DIRNAME)
export const rollbackObjectsDirectory = (runDir) => join(runDir, ROLLBACK_DIRNAME)
// A trailing UUID8 makes the name collision-proof: two quarantines of the same role from
// the same pid within one millisecond would otherwise target the same path, and `rename`
// onto a non-empty directory raises a bare ENOTEMPTY with no stable error code.
const quarantineDirectory = (runDir, role) =>
  join(runDir, `.objects-invalid-${role}-${Date.now()}-${process.pid}-${randomUUID().slice(0, 8)}`)

// Genuine absence is ENOENT/ENOTDIR; every other stat() failure (EACCES, EIO, ...) is a
// real fault that must propagate rather than collapse to "missing".
async function directoryExists(path) {
  try {
    return (await stat(path)).isDirectory()
  } catch (err) {
    if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return false
    throw objectsError('OBJECTS_ACCESS_FAILED', `could not check directory ${path}`, { path }, { cause: err })
  }
}

// A directory that is absent is `missing`; one that exists but fails full
// store verification is `invalid` and carries the specific error for the
// caller's error precedence. A `valid` result carries its assembled
// `aggregate` too — the valid:valid resolution below needs it to tell a
// genuine content conflict apart from two copies of the same snapshot.
export async function classifyObjectsDirectory(path) {
  if (!(await directoryExists(path))) return { state: 'missing' }
  try {
    const aggregate = await readObjectsDirectory(path)
    return { state: 'valid', aggregate }
  } catch (error) {
    return { state: 'invalid', error }
  }
}

export async function quarantineObjectsDirectory(runDir, role, source) {
  await rename(source, quarantineDirectory(runDir, role))
}

// See the module header for why 'valid:valid' maps to 'resolve-valid-valid'
// here instead of inventory's unconditional 'use-active-remove-rollback'.
// Naming note: this is the STATE-only lookup — 'resolve-valid-valid' is NOT
// an unconditional throw; applyRecoveryAction compares the two directories'
// actual content before deciding whether there is really anything to
// adjudicate (identical -> self-heal, different -> OBJECTS_RECOVERY_AMBIGUOUS).
function selectRecoveryAction(activeState, rollbackState) {
  return {
    'valid:missing': 'use-active',
    'valid:invalid': 'use-active-quarantine-rollback',
    'invalid:valid': 'quarantine-active-restore-rollback',
    'missing:valid': 'restore-rollback',
    'missing:missing': 'missing',
    'invalid:missing': 'throw-active',
    'missing:invalid': 'throw-recovery',
    'invalid:invalid': 'throw-recovery',
    'valid:valid': 'resolve-valid-valid',
  }[`${activeState}:${rollbackState}`]
}

// The rollback was already validated in place; re-validate after the rename so a failed
// restore surfaces as OBJECTS_RECOVERY_FAILED rather than a bare filesystem error.
async function restoreRollback(runDir) {
  const active = canonicalObjectsDirectory(runDir)
  try {
    await rename(rollbackObjectsDirectory(runDir), active)
    await readObjectsDirectory(active)
  } catch (error) {
    throw objectsError('OBJECTS_RECOVERY_FAILED', `could not restore rollback snapshot for ${runDir}`, { runDir }, { cause: error })
  }
}

// Minor fix: the original error (active.error, still referenced by the
// caller-supplied `active` classification) must never be mutated in place —
// build a new object sharing its prototype (so `code`/`instanceof` keep
// working) instead of writing recoveryAttempted onto the original.
function throwActive(active) {
  const error = Object.assign(
    Object.create(Object.getPrototypeOf(active.error)),
    active.error,
    { recoveryAttempted: false },
  )
  throw error
}

function throwRecovery(runDir, active, rollback) {
  throw objectsError(
    'OBJECTS_RECOVERY_FAILED',
    `no valid objects snapshot for ${runDir}`,
    { runDir, rollbackCause: rollback.error, recoveryAttempted: true },
    { cause: active.error },
  )
}

function throwAmbiguous(runDir) {
  throw objectsError(
    'OBJECTS_RECOVERY_AMBIGUOUS',
    `both the active and rollback objects directories are independently valid for ${runDir} — refusing to guess which is authoritative`,
    { runDir },
  )
}

// Reviewer finding 3: 'valid:valid' is only a genuine conflict when the two
// directories' CONTENT differs. A crash right after promoting a no-op
// update (transform output byte-identical to what was already active)
// leaves active and rollback holding the exact same snapshot — nothing to
// adjudicate, so this self-heals by dropping the redundant rollback instead
// of demanding manual intervention. A real content difference still fails
// closed exactly as before.
async function resolveValidValid(runDir, active, rollback) {
  if (canonicalLeanJson(active.aggregate) === canonicalLeanJson(rollback.aggregate)) {
    await rm(rollbackObjectsDirectory(runDir), { recursive: true, force: true })
    return 'valid'
  }
  throwAmbiguous(runDir)
}

async function applyRecoveryAction(action, { runDir, active, rollback }) {
  if (action === 'use-active') return 'valid'
  if (action === 'missing') return 'missing'
  if (action === 'throw-active') throwActive(active)
  if (action === 'throw-recovery') throwRecovery(runDir, active, rollback)
  if (action === 'resolve-valid-valid') return resolveValidValid(runDir, active, rollback)
  if (action === 'use-active-quarantine-rollback') {
    await quarantineObjectsDirectory(runDir, 'rollback', rollbackObjectsDirectory(runDir))
    return 'valid'
  }
  if (action === 'quarantine-active-restore-rollback') {
    await quarantineObjectsDirectory(runDir, 'active', canonicalObjectsDirectory(runDir))
    await restoreRollback(runDir)
    return 'valid'
  }
  if (action === 'restore-rollback') {
    await restoreRollback(runDir)
    return 'valid'
  }
  throw objectsError('OBJECTS_RECOVERY_FAILED', `unknown recovery action ${action}`, { runDir, action })
}

// Abandoned pre-promotion artifacts. Safe to delete only because the lock is held, so no
// live writer can own one, and only after the active/rollback pair has resolved (or thrown).
async function removeStagingSiblings(runDir) {
  const entries = await readdir(runDir, { withFileTypes: true }).catch((err) => {
    if (err.code === 'ENOENT') return []
    throw err
  })
  const stale = entries.filter((entry) => entry.isDirectory() && STAGING_PATTERN.test(entry.name))
  await Promise.all(stale.map((entry) => rm(join(runDir, entry.name), { recursive: true, force: true })))
}

/**
 * I/O: resolve `runDir`'s canonical objects directory to a sound state
 * before any read/transform/write proceeds. Caller must hold the commit
 * lock. Returns `{ status: 'valid' | 'missing' }` or throws
 * OBJECTS_RECOVERY_AMBIGUOUS / OBJECTS_RECOVERY_FAILED / the original
 * validation error (invalid-active-only). Never deletes invalid evidence —
 * it quarantines it beside the run dir instead.
 */
export async function recoverObjectsState(runDir) {
  const active = await classifyObjectsDirectory(canonicalObjectsDirectory(runDir))
  const rollback = await classifyObjectsDirectory(rollbackObjectsDirectory(runDir))
  const action = selectRecoveryAction(active.state, rollback.state)
  const status = await applyRecoveryAction(action, { runDir, active, rollback })
  await removeStagingSiblings(runDir)
  return { status }
}

/**
 * I/O: directory-swap promotion — atomic active+rollback pattern. `onStep`
 * is a test-only seam: throwing from it simulates a crash at that exact
 * point, leaving a real on-disk state the next locked recoverObjectsState
 * call resolves (or fails closed on, if ambiguous — see module header).
 */
export async function promoteObjectsStaging(runDir, staging, { onStep = () => {} } = {}) {
  const active = canonicalObjectsDirectory(runDir)
  const rollback = rollbackObjectsDirectory(runDir)
  const hadActive = await directoryExists(active)
  if (hadActive) {
    await rename(active, rollback)
    await onStep('active-renamed')
  }
  await rename(staging, active)
  await onStep('staging-renamed')
  await readObjectsDirectory(active)
  await onStep('active-validated')
  if (hadActive) {
    await rm(rollback, { recursive: true, force: true })
    await onStep('rollback-removed')
  }
}
