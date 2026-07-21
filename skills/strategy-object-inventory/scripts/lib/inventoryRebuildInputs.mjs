// I/O boundary: read and validate rebuild's on-disk inputs — the five shard files, and the
// aggregate fields that live only in the metadata.json being regenerated.
//
// Reads a shard WITHOUT consulting metadata: the digests and counts in metadata.json are exactly
// what is being regenerated, so trusting them here would defeat the repair. Only the shard's own
// self-describing fields are checked; anything worse fails loudly.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { INVENTORY_CATEGORIES, SHARD_FILES, assembleObjects } from './inventoryLayout.mjs'
import { emptyInventory } from './inventoryStore.mjs'
import { inventoryError } from './inventoryErrors.mjs'

const SCHEMA_VERSION = 2

function parseShard(raw, path, category) {
  try {
    return JSON.parse(raw)
  } catch {
    throw inventoryError('INVENTORY_SHARD_INVALID', `malformed JSON in ${path}`, { path, category })
  }
}

const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

// Rebuild-only, and deliberately stricter than the shared layout validation.
//
// `assembleObjects` -> `validateEntry` checks the envelope's key set, its position, and that the
// object's type routes to the shard it sits in. `categoryForObjectType(undefined)` is 'others',
// so ANY value — null, a string, {} — passes as an `others.json` entry. Every other write path
// derives its shards from objects the merge layer produced, and no hand edit can forge a matching
// SHA-256, so rebuild is the only way such an entry can reach a promoted store: it would stamp a
// fresh valid digest over the garbage, after which reads return it and queryCore dereferences
// `.name` on null. The check lives here rather than in inventoryLayout.mjs on purpose — tightening
// the shared read path would re-validate every already-committed store against a rule it was never
// written under.
function validateShardObjects(entries, path, category) {
  entries.forEach((entry, index) => {
    const object = entry?.object
    if (isPlainObject(object) && typeof object.name === 'string') return
    const position = Number.isInteger(entry?.position) ? entry.position : null
    throw inventoryError(
      'INVENTORY_SHARD_INVALID',
      `entry ${index} of the ${category} shard is not a usable object (needs an object with a string name)`,
      { path, category, index, position },
    )
  })
}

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
  validateShardObjects(document.entries, path, category)
  return document.entries
}

// Contiguity, duplicate positions and wrong-category placement all fail loudly here, before the
// caller has moved or written anything.
export async function readShardObjects(directory) {
  const entries = await Promise.all(INVENTORY_CATEGORIES.map((category) => readShardEntries(directory, category)))
  const shards = Object.fromEntries(INVENTORY_CATEGORIES.map((category, index) => [category, entries[index]]))
  return assembleObjects(shards)
}

const aggregateFallback = (envId) => {
  const { env, scan_roots, last_scanned_at } = emptyInventory({ id: envId })
  return { env, scan_roots, last_scanned_at }
}

// `env`, `scan_roots` and `last_scanned_at` live only in metadata.json — the file being
// regenerated. Carry them forward whenever the existing file still parses (a digest-only
// break leaves them perfectly intact). When it is genuinely missing or does not parse — a
// conflict-marker file is not JSON — they are unrecoverable, so they reset to the seed rather
// than being invented, and the caller is told via `recovered: false` so an operator can
// re-scan. Any OTHER read failure (EACCES, EIO, ...) is a real fault, indistinguishable from a
// conflict marker under a bare catch, and must propagate rather than silently reset the fields.
export async function readAggregateFields(directory, envId) {
  const fallback = aggregateFallback(envId)
  const raw = await readFile(join(directory, 'metadata.json'), 'utf8').catch((err) => {
    if (err.code === 'ENOENT') return null
    throw err
  })
  if (raw === null) return { recovered: false, ...fallback }
  try {
    const metadata = JSON.parse(raw)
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
