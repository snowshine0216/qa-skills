// I/O boundary: regenerate metadata.json from the five shard files.
// Assumes the environment lock is already held by the caller (same contract as
// inventoryRecovery.mjs). Reading and validating the shard inputs is inventoryRebuildInputs.mjs;
// this module resolves what stands in the way of the swap, then promotes.
//
// This is the ONE path that deliberately routes around recoverInventoryState. Every write
// rewrites metadata.json (five digests, five counts, total_objects), so metadata.json is a
// guaranteed git conflict between two branches that both ran `record` — and resolving it by
// hand means recomputing SHA-256, which nothing else here does. Recovery would throw on the
// resulting `invalid:missing` state before any write logic ran, so the store would be
// terminal. `rebuild` repairs the derived file; it never invents data.
import { lstat, mkdir, readdir, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { INVENTORY_CATEGORIES, SHARD_FILES } from './inventoryLayout.mjs'
import { environmentDirectory, inventoryDirectory, writeStagingSnapshot } from './inventoryStore.mjs'
import { classifyDirectory, promoteStaging, quarantine, rollbackDirectory } from './inventoryRecovery.mjs'
import { readAggregateFields, readShardObjects } from './inventoryRebuildInputs.mjs'
import { inventoryError } from './inventoryErrors.mjs'

const CANONICAL_ENTRIES = Object.freeze(['metadata.json', ...INVENTORY_CATEGORIES.map((category) => SHARD_FILES[category])])

// Same collision-proof naming as the recovery quarantines, with its own `stray` role so the
// two kinds of preserved evidence stay distinguishable on disk.
const strayQuarantineDirectory = (repoRoot, envId) =>
  join(environmentDirectory(repoRoot, envId), `.inventory-stray-${Date.now()}-${process.pid}-${randomUUID().slice(0, 8)}`)

// Stray visible entries are user artifacts (merge leftovers, editor backups). They are moved
// aside, never deleted — the same forensic guarantee recovery gives an invalid active or
// rollback directory. They must leave BEFORE promotion: the swap renames the active
// directory to .inventory-rollback and then removes it, which would take the stray with it.
// Dot-prefixed entries are left alone, matching validateDirectoryEntries' carve-out — which
// also means they do not survive the rebuild, since promotion swaps the whole directory.
async function quarantineStrays(repoRoot, envId, directory) {
  const names = await readdir(directory)
  const strays = names.filter((name) => !name.startsWith('.') && !CANONICAL_ENTRIES.includes(name)).sort()
  if (strays.length === 0) return []
  const target = strayQuarantineDirectory(repoRoot, envId)
  await mkdir(target, { recursive: true })
  await Promise.all(strays.map((name) => rename(join(directory, name), join(target, name))))
  return strays
}

// promoteStaging renames the active directory onto `.inventory-rollback`, and POSIX rename fails
// onto a non-empty directory. Every other write path has already had recovery resolve a leftover
// rollback; rebuild skips recovery, so it must resolve one itself — under a policy that can never
// discard an intact snapshot:
//
//   valid   -> REFUSE. A valid rollback is a complete store, and it is the copy ordinary recovery
//              restores (`invalid:valid` quarantines the active side and restores the rollback;
//              `missing:valid` restores it outright). Rebuilding over it would delete the only
//              intact data in the environment. The operator is told to let recovery run first —
//              any other verb does that — and can then rebuild if they still want to.
//   invalid -> quarantine as `.inventory-invalid-rollback-*`, the same never-deleted forensic
//              treatment recovery gives invalid evidence, and continue.
//   missing -> nothing to resolve.
//
// A fourth case exists only because classifyDirectory scores anything that is not a directory as
// `missing`: promotion renames onto this exact path, so a FILE or symlink there fails the swap
// with a bare ENOTDIR. It is refused too — it is not a snapshot, and it is not ours to delete.
//
// Classification is read-only, so it runs before the shards are read; the quarantine it implies
// runs after, keeping a failed rebuild a no-op on disk.
const blocked = (envId, path, reason) =>
  inventoryError('INVENTORY_REBUILD_BLOCKED', `cannot rebuild ${envId}: ${reason}`, { envId, path })

const pathExists = async (path) => lstat(path).then(() => true, () => false)

async function classifyLeftoverRollback(repoRoot, envId) {
  const path = rollbackDirectory(repoRoot, envId)
  const { state } = await classifyDirectory(path)
  if (state === 'valid') {
    throw blocked(envId, path, 'a valid rollback snapshot exists — recovery restores it, so rebuilding would discard intact data; run any other verb to recover first — but note that if the active directory is itself invalid (e.g. it holds hand edits you meant `rebuild` to adopt), recovery will shelve it as .inventory-invalid-active-* and restore this rollback snapshot in its place; nothing is lost, but those edits will not be adopted until you re-apply them and rebuild again')
  }
  if (state === 'missing' && await pathExists(path)) {
    throw blocked(envId, path, '.inventory-rollback exists but is not a directory — move it aside before rebuilding')
  }
  return state
}

export async function rebuildFromShards(repoRoot, envId, options = {}) {
  const directory = inventoryDirectory(repoRoot, envId)
  const rollbackState = await classifyLeftoverRollback(repoRoot, envId)
  const objects = await readShardObjects(directory)
  const fields = await readAggregateFields(directory, envId)
  if (rollbackState === 'invalid') await quarantine(repoRoot, envId, 'rollback', rollbackDirectory(repoRoot, envId))
  const quarantined = await quarantineStrays(repoRoot, envId, directory)
  const inventory = { env: fields.env, scan_roots: fields.scan_roots, last_scanned_at: fields.last_scanned_at, objects }
  await promoteStaging(repoRoot, envId, await writeStagingSnapshot(repoRoot, envId, inventory), options)
  return { rebuilt: true, totalObjects: objects.length, metadataRecovered: fields.recovered, quarantined }
}
