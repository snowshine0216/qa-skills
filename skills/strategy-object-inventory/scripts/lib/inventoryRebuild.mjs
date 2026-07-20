// I/O boundary: regenerate metadata.json from the five shard files.
// Assumes the environment lock is already held by the caller (same contract as
// inventoryRecovery.mjs).
//
// This is the ONE path that deliberately routes around recoverInventoryState. Every write
// rewrites metadata.json (five digests, five counts, total_objects), so metadata.json is a
// guaranteed git conflict between two branches that both ran `record` — and resolving it by
// hand means recomputing SHA-256, which nothing else here does. Recovery would throw on the
// resulting `invalid:missing` state before any write logic ran, so the store would be
// terminal. `rebuild` repairs the derived file; it never invents data.
import { mkdir, readFile, readdir, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { INVENTORY_CATEGORIES, SHARD_FILES, assembleObjects } from './inventoryLayout.mjs'
import { environmentDirectory, inventoryDirectory, emptyInventory, writeStagingSnapshot } from './inventoryStore.mjs'
import { classifyDirectory, promoteStaging, quarantine, rollbackDirectory } from './inventoryRecovery.mjs'
import { inventoryError } from './inventoryErrors.mjs'

const SCHEMA_VERSION = 2
const CANONICAL_ENTRIES = Object.freeze(['metadata.json', ...INVENTORY_CATEGORIES.map((category) => SHARD_FILES[category])])

// Same collision-proof naming as the recovery quarantines, with its own `stray` role so the
// two kinds of preserved evidence stay distinguishable on disk.
const strayQuarantineDirectory = (repoRoot, envId) =>
  join(environmentDirectory(repoRoot, envId), `.inventory-stray-${Date.now()}-${process.pid}-${randomUUID().slice(0, 8)}`)

// Reads a shard WITHOUT consulting metadata: the digests and counts in metadata.json are
// exactly what is being regenerated, so trusting them here would defeat the repair. Only
// the shard's own self-describing fields are checked; anything worse fails loudly.
async function readShardEntries(directory, category) {
  const path = join(directory, SHARD_FILES[category])
  const raw = await readFile(path, 'utf8').catch((err) => {
    if (err.code === 'ENOENT') throw inventoryError('INVENTORY_SHARD_MISSING', `missing required file ${path}`, { path, category })
    throw err
  })
  const document = parseShard(raw, path, category)
  if (document?.schema_version !== SCHEMA_VERSION) {
    throw inventoryError('INVENTORY_SCHEMA_UNSUPPORTED', `unsupported shard schema_version ${document?.schema_version}`, { path, category })
  }
  if (document.category !== category) {
    throw inventoryError('INVENTORY_SHARD_INVALID', `category mismatch in ${category} shard`, { path, category })
  }
  if (!Array.isArray(document.entries)) {
    throw inventoryError('INVENTORY_SHARD_INVALID', `entries must be an array in ${category} shard`, { path, category })
  }
  return document.entries
}

function parseShard(raw, path, category) {
  try {
    return JSON.parse(raw)
  } catch {
    throw inventoryError('INVENTORY_SHARD_INVALID', `malformed JSON in ${path}`, { path, category })
  }
}

const aggregateFallback = (envId) => {
  const { env, scan_roots, last_scanned_at } = emptyInventory({ id: envId })
  return { env, scan_roots, last_scanned_at }
}

// `env`, `scan_roots` and `last_scanned_at` live only in metadata.json — the file being
// regenerated. Carry them forward whenever the existing file still parses (a digest-only
// break leaves them perfectly intact). When it does not parse — a conflict-marker file is
// not JSON — they are unrecoverable, so they reset to the seed rather than being invented,
// and the caller is told via `metadataRecovered: false` so an operator can re-scan.
async function readAggregateFields(directory, envId) {
  const fallback = aggregateFallback(envId)
  try {
    const metadata = JSON.parse(await readFile(join(directory, 'metadata.json'), 'utf8'))
    return {
      recovered: true,
      env: metadata.env ?? fallback.env,
      scan_roots: Array.isArray(metadata.scan_roots) ? metadata.scan_roots : fallback.scan_roots,
      last_scanned_at: metadata.last_scanned_at ?? fallback.last_scanned_at,
    }
  } catch {
    return { recovered: false, ...fallback }
  }
}

// Stray visible entries are user artifacts (merge leftovers, editor backups). They are moved
// aside, never deleted — the same forensic guarantee recovery gives an invalid active or
// rollback directory. They must leave BEFORE promotion: the swap renames the active
// directory to .inventory-rollback and then removes it, which would take the stray with it.
// Dot-prefixed entries are left alone, matching validateDirectoryEntries' carve-out.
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
// Classification is read-only, so it runs before the shards are read; the quarantine it implies
// runs after, keeping a failed rebuild a no-op on disk.
async function classifyLeftoverRollback(repoRoot, envId) {
  const path = rollbackDirectory(repoRoot, envId)
  const { state } = await classifyDirectory(path)
  if (state !== 'valid') return state
  throw inventoryError(
    'INVENTORY_REBUILD_BLOCKED',
    `a valid rollback snapshot exists for ${envId}: recovery restores it, so rebuilding would discard intact data — run any other verb to recover first`,
    { envId, path },
  )
}

export async function rebuildFromShards(repoRoot, envId, options = {}) {
  const directory = inventoryDirectory(repoRoot, envId)
  const rollbackState = await classifyLeftoverRollback(repoRoot, envId)
  const entries = await Promise.all(INVENTORY_CATEGORIES.map((category) => readShardEntries(directory, category)))
  const shards = Object.fromEntries(INVENTORY_CATEGORIES.map((category, index) => [category, entries[index]]))
  // Contiguity, duplicate positions and wrong-category placement all fail loudly here,
  // before anything is moved or written.
  const objects = assembleObjects(shards)
  const fields = await readAggregateFields(directory, envId)
  if (rollbackState === 'invalid') await quarantine(repoRoot, envId, 'rollback', rollbackDirectory(repoRoot, envId))
  const quarantined = await quarantineStrays(repoRoot, envId, directory)
  const inventory = { env: fields.env, scan_roots: fields.scan_roots, last_scanned_at: fields.last_scanned_at, objects }
  await promoteStaging(repoRoot, envId, await writeStagingSnapshot(repoRoot, envId, inventory), options)
  return { rebuilt: true, totalObjects: objects.length, metadataRecovered: fields.recovered, quarantined }
}
