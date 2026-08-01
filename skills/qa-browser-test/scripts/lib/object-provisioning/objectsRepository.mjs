// Object repository seam. Increment 1 kept every run legacy on disk; Task 7 activates the canonical
// object shard directory for reads AND for two new locked write paths —
// installObjectsManifest (fresh runs) and updateObjectsManifest's canonical
// branch (mutating an already-canonical run). Mirrors progressRepository.mjs's
// detection pattern — see plan-shared-context.md Global Constraints: legacy
// monoliths remain readable; coexisting legacy+canonical forms fail closed
// on ordinary reads.
//
// `replaceObjectsManifest` remains the sanctioned DIRECT writer of the
// LEGACY objects_to_create.json monolith — a raw, unconditional overwrite
// EXCEPT it now (Task 8b) fails closed with OBJECTS_LAYOUT_AMBIGUOUS when a
// canonical directory already exists, rather than writing a legacy file
// beside it. Task 8 (Increment 2 activation) flips `updateObjectsManifest`'s
// own auto-detected legacy branch from "silently read-transform-write the
// monolith" to OBJECTS_MIGRATION_REQUIRED: reads of a legacy monolith stay
// allowed (readObjectsManifest), only its AUTOMATIC mutation via
// updateObjectsManifest is blocked until the run migrates to the canonical
// directory (Task 9's migrateObjectsArtifact).
//
// Task 8b adds `updateObjectsManifestLocked` — the SAME detect+branch body,
// factored out so a caller that already holds withCommitLock (e.g.
// commitObjectManifestSync.mjs, inside commitUnitLocked) can mutate the artifact
// without re-acquiring the (non-reentrant) lock. `updateObjectsManifest`
// itself is now a thin `withCommitLock` wrapper around it.

import { lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { materializeDerivedSnapshot } from '../run-artifacts/derivedSnapshot.mjs'
import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { objectsError } from './objectsErrors.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { writeObjectsStagingSnapshot, readObjectsDirectory } from './objectsStore.mjs'
import { canonicalObjectsDirectory, promoteObjectsStaging, recoverObjectsState } from './objectsRecovery.mjs'
import { partitionObjectsAggregate, assembleObjectsAggregate } from './objectsLayout.mjs'
import { DEFAULT_OBJECTS_POLICY } from './objectsPolicy.mjs'
const LEGACY_FILENAME = 'objects_to_create.json'
const CANONICAL_DIRNAME = 'objects_to_create'
const KEYED_COLLECTIONS = ['strategy_objects', 'standalone_files', 'objects']

export const legacyObjectsManifestFile = (runDir) => join(runDir, LEGACY_FILENAME)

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

// I/O: on-disk layout detection shared by readObjectsManifest,
// updateObjectsManifest, and installObjectsManifest — one place decides
// whether a run is legacy-only, canonical-only, both (ambiguous), or neither.
async function detectObjectsFormat(runDir) {
  const legacyPath = legacyObjectsManifestFile(runDir)
  const canonicalDir = join(runDir, CANONICAL_DIRNAME)
  const [legacyStat, canonicalStat] = await Promise.all([statOrNull(legacyPath), statOrNull(canonicalDir)])
  return {
    legacyPath,
    canonicalDir,
    legacyPresent: legacyStat !== null && legacyStat.isFile(),
    canonicalPresent: canonicalStat !== null && canonicalStat.isDirectory(),
  }
}

/**
 * I/O: read the object repository aggregate for `runDir`, detecting on-disk
 * layout and failing closed on ambiguity. Returns the raw manifest object on
 * a legacy-only run (the same shape callers have always received) or the
 * fully-verified, assembled aggregate on a canonical-only run (Task 7 — real
 * shard/manifest assembly, never a silent stub or a fallback to legacy on a
 * corrupt canonical directory), and throws on the missing and ambiguous
 * states.
 *
 * Repository-native: throws OBJECTS_MISSING when nothing exists, so callers
 * in this module (updateObjectsManifest, materializeObjectsSnapshot) get a
 * named error instead of silently operating on nothing. objectsManifest.mjs
 * re-exports a WRAPPED version that catches OBJECTS_MISSING and resolves to
 * `null` instead, preserving the pre-repository contract existing
 * production callers depend on.
 */
export async function readObjectsManifest(runDir) {
  const { legacyPath, canonicalDir, legacyPresent, canonicalPresent } = await detectObjectsFormat(runDir)

  if (legacyPresent && canonicalPresent) {
    throw objectsError(
      'OBJECTS_LAYOUT_AMBIGUOUS',
      `both legacy file and canonical directory exist under ${runDir} — refusing to guess which is authoritative`,
      { runDir, legacyPath, canonicalDir },
    )
  }
  if (legacyPresent) return readJson(legacyPath, null)
  if (canonicalPresent) return readObjectsDirectory(canonicalDir)

  throw objectsError(
    'OBJECTS_MISSING',
    `no objects_to_create artifact found under ${runDir} (checked ${legacyPath} and ${canonicalDir})`,
    { runDir, legacyPath, canonicalDir },
  )
}

/**
 * I/O: transitional repository-owned legacy writer — the ONLY sanctioned way
 * to write objects_to_create.json during Increment 1. Task 8b hardening:
 * fails closed with OBJECTS_LAYOUT_AMBIGUOUS rather than writing a legacy
 * monolith beside an already-canonical `objects_to_create/` directory — the
 * exact ambiguous-layout state readObjectsManifest already refuses to guess
 * at. A truly missing manifest is unaffected (still an unconditional
 * create/overwrite); this only blocks the canonical-already-exists case.
 */
export async function replaceObjectsManifest(runDir, aggregate) {
  const { legacyPath, canonicalDir, canonicalPresent } = await detectObjectsFormat(runDir)
  if (canonicalPresent) {
    throw objectsError(
      'OBJECTS_LAYOUT_AMBIGUOUS',
      `refusing to write legacy objects_to_create.json at ${runDir} — a canonical objects_to_create/ directory already exists there`,
      { runDir, legacyPath, canonicalDir },
    )
  }
  await writeJsonAtomic(legacyPath, aggregate)
  return aggregate
}

// I/O: the canonical-directory branch of updateObjectsManifest's body —
// assumes the commit lock is ALREADY held by the caller (never acquires its
// own; nesting two withCommitLock calls on the same runDir would deadlock).
// Recovers first — this also heals/fails-closed an orphaned rollback left by
// a crashed prior promotion even when `objects_to_create` itself is
// currently absent, which is exactly the state a live concurrent promotion
// passes through mid-swap (see updateObjectsManifest's TOCTOU note below).
// Re-reads the CURRENT on-disk aggregate from inside the lock (never a
// snapshot captured before acquiring it) so two concurrent updates against
// different identities both survive rather than one clobbering the other.
// Short-circuits a genuine no-op (byte-identical transform output) without
// promoting at all — fewer promotions means fewer valid:valid crash windows.
async function performCanonicalUpdate(runDir, transform) {
  const recovery = await recoverObjectsState(runDir)
  if (recovery.status !== 'valid') {
    throw objectsError('OBJECTS_MISSING', `no objects_to_create artifact found under ${runDir} after recovery`, { runDir })
  }
  const current = await readObjectsDirectory(canonicalObjectsDirectory(runDir))
  const next = transform(current)
  if (canonicalLeanJson(next) === canonicalLeanJson(current)) return next
  const staging = await writeObjectsStagingSnapshot(runDir, next)
  await promoteObjectsStaging(runDir, staging)
  return next
}

/**
 * I/O: SAME format-detection-and-branch semantics as updateObjectsManifest
 * below (legacy → OBJECTS_MIGRATION_REQUIRED, ambiguous → OBJECTS_LAYOUT_AMBIGUOUS,
 * canonical/missing → performCanonicalUpdate), but assumes the commit lock is
 * ALREADY HELD by the caller — this function never calls withCommitLock
 * itself.
 *
 * *** Only call this from inside a `withCommitLock(runDir, ...)` callback. ***
 * withCommitLock is a single, NON-REENTRANT, O_EXCL file lock (commitLock.mjs)
 * — calling plain updateObjectsManifest (which acquires its own lock) from a
 * caller that already holds the lock would have that caller queue behind
 * itself and eventually fail with LOCK_TIMEOUT. Task 8b introduced this
 * variant specifically for atomicUnitCommit.mjs's commitUnitLocked/
 * commitCheckLocked, which run their object-status mutation entirely inside
 * commitUnit's outer withCommitLock.
 */
export async function updateObjectsManifestLocked(runDir, transform) {
  const { legacyPresent, canonicalPresent, legacyPath } = await detectObjectsFormat(runDir)
  if (legacyPresent && canonicalPresent) {
    throw objectsError(
      'OBJECTS_LAYOUT_AMBIGUOUS',
      `both legacy file and canonical directory exist under ${runDir} — refusing to guess which is authoritative`,
      { runDir },
    )
  }
  if (legacyPresent) {
    throw objectsError(
      'OBJECTS_MIGRATION_REQUIRED',
      `cannot mutate legacy objects_to_create.json at ${runDir} — migrate it to the canonical objects_to_create/ directory before further mutation (reads remain allowed) — run: bash skills/qa-browser-test/scripts/run.sh migrate-run-artifacts ${runDir}`,
      { runDir, legacyPath },
    )
  }
  // No legacy file: canonicalPresent OR neither. Either way,
  // performCanonicalUpdate's own recovery step resolves it correctly —
  // including the "canonicalPresent was false only because a crash left
  // an orphaned rollback behind" case detectObjectsFormat alone can't see.
  return performCanonicalUpdate(runDir, transform)
}

/**
 * I/O: read-transform-write over the repository-owned objects artifact.
 * `transform` must be pure — it receives the current aggregate and must
 * return a new value rather than mutating its argument (repo convention:
 * immutability). On a legacy-only run this throws OBJECTS_MIGRATION_REQUIRED
 * (Task 8, Increment 2 activation) — legacy monoliths remain readable via
 * readObjectsManifest, but updateObjectsManifest itself no longer silently
 * auto-writes one; the run must migrate to the canonical directory first
 * (Task 9's migrateObjectsArtifact). On a canonical-only OR missing run it
 * instead runs the full recover -> read -> transform -> repartition -> stage
 * -> promote cycle (Task 7). Throws OBJECTS_MISSING/OBJECTS_LAYOUT_AMBIGUOUS
 * the same way readObjectsManifest does when there is nothing sound to update.
 *
 * The ENTIRE format-detection-and-branch decision (updateObjectsManifestLocked
 * above) now runs INSIDE withCommitLock — never before acquiring it. Detecting
 * outside the lock (the pre-fix shape) let a concurrent caller observe another
 * writer's transient mid-promotion window (the instant between rename(active,
 * rollback) and rename(staging, active), where NEITHER form is visible on
 * disk) and misroute into the unlocked legacy branch — writing a legacy
 * monolith beside what becomes a canonical directory (permanent
 * OBJECTS_LAYOUT_AMBIGUOUS) or throwing a spurious OBJECTS_MISSING. Because
 * every promotion (here and in installObjectsManifest) already holds this
 * same lock, a concurrent caller now simply queues behind it instead.
 */
export async function updateObjectsManifest(runDir, transform) {
  return withCommitLock(runDir, () => updateObjectsManifestLocked(runDir, transform))
}

// Pure: the canonical directory always materializes every declared
// collection key of its schema (assembleObjectsAggregate fills an absent
// key back in as `[]`), but a caller's raw input aggregate commonly omits
// keys it has nothing to say about — real agent-produced aggregates omit
// iteration_fixture_bindings, for instance. Round `aggregate` through the
// same partition/assemble pipeline the store itself uses so an idempotency
// comparison sees the SAME normal form on both sides, regardless of which
// keys the caller happened to include.
function normalizeObjectsAggregate(aggregate, policy = DEFAULT_OBJECTS_POLICY) {
  return assembleObjectsAggregate(partitionObjectsAggregate(aggregate, policy))
}

/**
 * I/O: create the canonical objects directory for a run that has no prior
 * objects artifact (`expectedFormat: 'missing'` — the only supported value
 * today; a future migration task adds others). Runs under the commit lock:
 * recovers first, then compares any already-present canonical aggregate
 * against a NORMALIZED form of `aggregate` (see normalizeObjectsAggregate)
 * by canonical lean bytes — byte-identical input is a genuine no-op
 * (idempotent, including across retries whose raw input omits a key the
 * store always materializes), a different aggregate throws
 * OBJECTS_ALREADY_EXISTS without touching the existing winner. A pre-
 * existing legacy monolith also throws OBJECTS_ALREADY_EXISTS (nothing
 * about "missing" holds).
 */
export async function installObjectsManifest(runDir, aggregate, { expectedFormat } = {}) {
  if (expectedFormat !== 'missing') {
    throw objectsError(
      'OBJECTS_INSTALL_UNSUPPORTED_FORMAT',
      `installObjectsManifest only supports expectedFormat "missing", got ${JSON.stringify(expectedFormat)}`,
      { runDir, expectedFormat },
    )
  }
  return withCommitLock(runDir, async () => {
    const { legacyPresent } = await detectObjectsFormat(runDir)
    const recovery = await recoverObjectsState(runDir)

    if (recovery.status === 'valid') {
      const existing = await readObjectsDirectory(canonicalObjectsDirectory(runDir))
      const normalized = normalizeObjectsAggregate(aggregate)
      if (canonicalLeanJson(existing) === canonicalLeanJson(normalized)) return existing
      throw objectsError('OBJECTS_ALREADY_EXISTS', `a different canonical objects aggregate already exists under ${runDir}`, { runDir })
    }
    if (legacyPresent) {
      throw objectsError('OBJECTS_ALREADY_EXISTS', `a legacy objects_to_create.json already exists under ${runDir}`, { runDir })
    }

    const staging = await writeObjectsStagingSnapshot(runDir, aggregate)
    await promoteObjectsStaging(runDir, staging)
    return aggregate
  })
}

/**
 * I/O: object-specific wrapper over `materializeDerivedSnapshot` — reads the
 * current repository aggregate and snapshots its canonical lean JSON bytes
 * immutably at `derived/objects_to_create.<sha256>.json`. The
 * OBJECTS_SNAPSHOT_UNAVAILABLE guard below is defensive — every production
 * read path (legacy and canonical, since Task 7) now returns a real
 * aggregate object or throws, so `null` should never reach here.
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
