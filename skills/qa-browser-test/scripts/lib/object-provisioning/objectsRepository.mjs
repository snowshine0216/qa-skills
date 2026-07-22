// I/O + pure identity boundary: the object repository seam (Increment 1 of
// run-dir-sharding — runs stay legacy on disk; this module only adds the
// repository seam plus qualified-identity resolution later increments route
// through). Mirrors progressRepository.mjs's detection pattern — see
// plan-shared-context.md Global Constraints: legacy monoliths remain
// readable; coexisting legacy+canonical forms fail closed on ordinary reads.
//
// `replaceObjectsManifest` is the ONLY sanctioned writer of
// objects_to_create.json. Task 8 flips post-activation legacy mutation to
// OBJECTS_MIGRATION_REQUIRED; that rejection is intentionally NOT
// implemented yet — repository-owned legacy mutation is allowed throughout
// Increment 1.

import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { objectsError } from './objectsErrors.mjs'

const LEGACY_FILENAME = 'objects_to_create.json'
const CANONICAL_DIRNAME = 'objects_to_create'
const KEYED_COLLECTIONS = ['strategy_objects', 'standalone_files', 'objects']

// I/O: lstat that resolves to null on ENOENT instead of throwing, so callers
// can branch on presence without a try/catch at every call site.
async function statOrNull(path) {
  try {
    return await lstat(path)
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

/**
 * I/O: read the object repository aggregate for `runDir`, detecting on-disk
 * layout and failing closed on ambiguity. Returns the raw manifest object on
 * a legacy-only run (the same shape callers have always received), `null` on
 * a canonical-only run (detection stub — full shard/manifest assembly is
 * Task 7), and throws on the missing and ambiguous states.
 *
 * Repository-native: throws OBJECTS_MISSING when nothing exists, so callers
 * in this module (updateObjectsManifest, materializeObjectsSnapshot) get a
 * named error instead of silently operating on nothing. objectsManifest.mjs
 * re-exports a WRAPPED version that catches OBJECTS_MISSING and resolves to
 * `null` instead, preserving the pre-repository contract existing
 * production callers depend on.
 */
export async function readObjectsManifest(runDir) {
  const legacyPath = join(runDir, LEGACY_FILENAME)
  const canonicalDir = join(runDir, CANONICAL_DIRNAME)

  const [legacyStat, canonicalStat] = await Promise.all([statOrNull(legacyPath), statOrNull(canonicalDir)])
  const legacyPresent = legacyStat !== null && legacyStat.isFile()
  const canonicalPresent = canonicalStat !== null && canonicalStat.isDirectory()

  if (legacyPresent && canonicalPresent) {
    throw objectsError(
      'OBJECTS_LAYOUT_AMBIGUOUS',
      `both legacy file and canonical directory exist under ${runDir} — refusing to guess which is authoritative`,
      { runDir, legacyPath, canonicalDir },
    )
  }
  if (legacyPresent) return readJson(legacyPath, null)
  if (canonicalPresent) return null // detection-only stub — Task 7 lands full shard/manifest assembly

  throw objectsError(
    'OBJECTS_MISSING',
    `no objects_to_create artifact found under ${runDir} (checked ${legacyPath} and ${canonicalDir})`,
    { runDir, legacyPath, canonicalDir },
  )
}

/**
 * I/O: transitional repository-owned legacy writer — the ONLY sanctioned way
 * to write objects_to_create.json during Increment 1.
 */
export async function replaceObjectsManifest(runDir, aggregate) {
  await writeJsonAtomic(join(runDir, LEGACY_FILENAME), aggregate)
  return aggregate
}

/**
 * I/O: read-transform-write over the repository-owned legacy artifact.
 * `transform` must be pure — it receives the current aggregate and must
 * return a new value rather than mutating its argument (repo convention:
 * immutability). Throws OBJECTS_MISSING/OBJECTS_LAYOUT_AMBIGUOUS the same
 * way readObjectsManifest does when there is nothing sound to update.
 */
export async function updateObjectsManifest(runDir, transform) {
  const current = await readObjectsManifest(runDir)
  const next = transform(current)
  await replaceObjectsManifest(runDir, next)
  return next
}

/**
 * I/O: object-specific wrapper over `materializeDerivedSnapshot` — reads the
 * current repository aggregate and snapshots its canonical lean JSON bytes
 * immutably at `derived/objects_to_create.<sha256>.json`. Throws
 * OBJECTS_SNAPSHOT_UNAVAILABLE instead of letting canonicalLeanJson/
 * sha256Bytes fail on `null` (today, only the canonical-only detection stub
 * hits this — see Task 7).
 *
 * @returns {Promise<{ path: string, sha256: string, bytes: string }>}
 */
export async function materializeObjectsSnapshot(runDir) {
  const aggregate = await readObjectsManifest(runDir)
  if (aggregate === null || typeof aggregate !== 'object') {
    throw objectsError(
      'OBJECTS_SNAPSHOT_UNAVAILABLE',
      `no objects aggregate available to snapshot under ${runDir} (canonical-only runs are not yet assembled — see Task 7)`,
      { runDir },
    )
  }
  return materializeDerivedSnapshot({
    runDir,
    stem: 'objects_to_create',
    extension: 'json',
    bytes: canonicalLeanJson(aggregate),
  })
}

// Pure: the collections present on `manifest`, keyed by collection name.
// sub-object-v1 (matrix) manifests only ever have 'objects'; legacy
// manifests only ever have 'strategy_objects' and 'standalone_files'.
function collectionsOf(manifest) {
  if (isSubObjectV1(manifest)) return { objects: manifest.objects || [] }
  return {
    strategy_objects: manifest.strategy_objects || [],
    standalone_files: manifest.standalone_files || [],
  }
}

// Pure: the bare (unqualified) key of an entry within `collection`.
function bareKeyOf(collection, entry) {
  return collection === 'objects' ? entry.id : entry.name
}

/**
 * Pure: the qualified identity of `entry` within `collection` —
 * `<collection>/<key>`, keyed by `id` for the 'objects' collection and by
 * `name` for 'strategy_objects'/'standalone_files'.
 */
export function qualifiedObjectKey(collection, entry) {
  return `${collection}/${bareKeyOf(collection, entry)}`
}

// Pure: split a qualified identity ("strategy_objects/A") into its
// collection and bare key, or null when `identity` is not qualified.
function splitQualified(identity) {
  for (const collection of KEYED_COLLECTIONS) {
    const prefix = `${collection}/`
    if (identity.startsWith(prefix)) return { collection, key: identity.slice(prefix.length) }
  }
  return null
}

// Pure: resolve an already-qualified identity against `manifest`.
function resolveQualified(manifest, collection, key, identity) {
  const entries = collectionsOf(manifest)[collection] || []
  const matches = entries.filter((entry) => bareKeyOf(collection, entry) === key)
  if (matches.length === 0) {
    throw objectsError('OBJECT_IDENTITY_NOT_FOUND', `no object found for qualified identity "${identity}"`, { identity })
  }
  if (matches.length > 1) {
    throw objectsError(
      'OBJECT_IDENTITY_AMBIGUOUS',
      `qualified identity "${identity}" matches ${matches.length} entries within collection "${collection}"`,
      { identity, collection },
    )
  }
  return { collection, entry: matches[0], key: qualifiedObjectKey(collection, matches[0]) }
}

// Pure: resolve a bare identity by searching every collection on `manifest`.
function resolveBare(manifest, identity) {
  const found = []
  for (const [collection, entries] of Object.entries(collectionsOf(manifest))) {
    for (const entry of entries) {
      if (bareKeyOf(collection, entry) === identity) found.push({ collection, entry })
    }
  }
  if (found.length === 0) {
    throw objectsError('OBJECT_IDENTITY_NOT_FOUND', `no object found for identity "${identity}"`, { identity })
  }
  const collections = [...new Set(found.map((f) => f.collection))]
  if (found.length > 1) {
    const message = collections.length > 1
      ? `identity "${identity}" matches entries in multiple collections (${collections.join(', ')}) — qualify it as "<collection>/${identity}"`
      : `identity "${identity}" matches ${found.length} entries within collection "${collections[0]}"`
    throw objectsError('OBJECT_IDENTITY_AMBIGUOUS', message, { identity, collections })
  }
  const { collection, entry } = found[0]
  return { collection, entry, key: qualifiedObjectKey(collection, entry) }
}

/**
 * Pure: resolve a qualified (`<collection>/<key>`) or bare identity against
 * `manifest`. A bare identity matching entries in more than one collection —
 * or more than one entry within the same collection, even when qualified —
 * throws OBJECT_IDENTITY_AMBIGUOUS. The same bare text in different
 * collections is valid and resolves cleanly once qualified.
 * @returns {{ collection: string, entry: object, key: string }}
 */
export function resolveQualifiedObject(manifest, identity) {
  const qualified = splitQualified(identity)
  return qualified
    ? resolveQualified(manifest, qualified.collection, qualified.key, identity)
    : resolveBare(manifest, identity)
}
