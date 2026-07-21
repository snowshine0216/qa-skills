// The ONLY production read/update boundary for the parity map (ADR 0025 §6).
//
// Storage is per-feature SHARDS at references/parity-map/<KEY>.json (injectable
// via FQPO_PARITY_MAP_DIR), not a single document. Parallel feature runs write
// DIFFERENT files, so there is no write contention and deliberately NO lock:
// correctness rests on (a) every write being a writeJsonAtomic read-modify-write
// (atomic rename -> never a torn shard), (b) this single fail-closed
// schema-validating boundary, and (c) single-writer-per-shard (a feature's phases
// run sequentially; the same feature is never run concurrently). Same-shard
// concurrency safety is explicitly DEFERRED — if a parallel batch runner ever
// writes one shard concurrently, a lock reintroduced HERE is the fix.
//
// Fail-closed is the point: a corrupt persisted answer must never degrade to
// "unmapped" (which would silently re-ask, or worse, silently re-decide).
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import {
  mergeParityEntry,
  capabilityAssociationMatchesDecision,
} from '../featureRouting/featureTypeRouting.mjs'
import {
  hashCapabilityReference,
  normalizeReference,
  isReferenceHash,
  isSafeCapabilitySlug,
} from '../featureRouting/referenceHashing.mjs'
import { PARITY_SHARD_SCHEMA_VERSION, fail, validateShardDocument, validateEntry } from './parityShardSchema.mjs'

export { PARITY_SHARD_SCHEMA_VERSION }
const FEATURE_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
// The complete capability-association group — removed together on demotion so a
// demote can never leave a half-bound entry.
const ASSOCIATION_FIELDS = ['capability_matrix', 'capability_reference_hash']

// Pure: injectable shard directory (the ONLY resolver, used by BOTH the read and
// persist sides) — benchmarks point it at temp dirs; the committed shards are
// never touched.
export function resolveParityMapDir(env = process.env) {
  return env.FQPO_PARITY_MAP_DIR || join(getSkillRoot(), 'references', 'parity-map')
}

// Pure: <dir>/<KEY>.json, with the key itself validated — a feature key becomes a
// filename, so traversal/space/empty keys are rejected before any path join.
export function shardPathFor(mapDir, featureId) {
  if (typeof featureId !== 'string' || !FEATURE_KEY_RE.test(featureId)) {
    fail('PARITY_MAP_INVALID_FEATURE_KEY', `${JSON.stringify(featureId)} is not a safe feature key (expected ${FEATURE_KEY_RE})`)
  }
  return join(mapDir, `${featureId}.json`)
}

// I/O: one shard. ENOENT (unmapped — the expected common case) is the ONLY
// tolerated fault; syntax errors, permission faults, and schema corruption all
// throw with bytes preserved.
export async function readParityShard(mapDir, featureId) {
  const path = shardPathFor(mapDir, featureId)
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (err) {
    if (err && err.code === 'ENOENT') return null
    fail('PARITY_MAP_SHARD_UNREADABLE', `${path} could not be read (${err.message}) — refusing to treat a persisted answer as unmapped`)
  }
  let doc
  try {
    doc = JSON.parse(raw)
  } catch (err) {
    fail('PARITY_MAP_SHARD_MALFORMED', `${path} is not valid JSON (${err.message}) — repair or delete it; it will not be silently replaced`)
  }
  return validateShardDocument(doc, featureId, path)
}

// I/O: whole-map read for back-testing (spec §8.1's classify(evidence) ==
// recorded_label corpus) and operator inspection. Fails closed on any bad shard.
export async function readAllParityShards(mapDir) {
  let names
  try {
    names = await readdir(mapDir)
  } catch (err) {
    if (err && err.code === 'ENOENT') return { features: {} }
    fail('PARITY_MAP_DIR_UNREADABLE', `${mapDir} could not be listed (${err.message})`)
  }
  const keys = names.filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -'.json'.length)).sort()
  const entries = await Promise.all(keys.map(async (key) => [key, await readParityShard(mapDir, key)]))
  return { features: Object.fromEntries(entries.filter(([, entry]) => entry !== null)) }
}

// I/O: the atomic read-modify-write. Validates the MERGED entry before writing,
// so a bad patch leaves bytes unchanged, and returns the exact committed entry.
export async function updateParityShard(mapDir, featureId, patch) {
  const path = shardPathFor(mapDir, featureId)
  const existing = await readParityShard(mapDir, featureId) // fails closed on corruption
  const entry = mergeParityEntry(existing, patch)
  validateEntry(entry, path)
  await writeJsonAtomic(path, { schema_version: PARITY_SHARD_SCHEMA_VERSION, feature_key: featureId, entry })
  return structuredClone(entry)
}

// I/O: the ONLY decision writer. When a patch changes the normalized
// legacy_reference while an association exists, the decision fields are updated
// but the association keeps its binding to the OLD reference (backfilling that
// old hash if absent) — an old slug is never relabeled as evidence for a new
// reference. Same-reference entries backfill the current hash.
export async function persistFeatureDecision(mapDir, featureId, decisionFields) {
  const existing = await readParityShard(mapDir, featureId)
  return updateParityShard(mapDir, featureId, { ...decisionFields, ...associationBindingPatch(existing, decisionFields) })
}

// Pure: the hash-preservation rule above, isolated.
function associationBindingPatch(existing, decisionFields) {
  if (!existing || !existing.capability_matrix) return {}
  if (isReferenceHash(existing.capability_reference_hash)) return {} // already bound; never rewrite
  const oldReference = normalizeReference(existing.legacy_reference)
  if (!oldReference) return {}
  return { capability_reference_hash: hashCapabilityReference(oldReference) }
}

// I/O: the ONLY association writer. Rereads the CURRENT decision and succeeds
// only if it is still `required` and still bound to the expected reference —
// this is what stops an A-research worker from binding slug/hash(A) after a
// concurrent A->B correction.
export async function associateCapabilityArticle(mapDir, featureId, { slug, expectedReferenceHash }) {
  if (!isSafeCapabilitySlug(slug)) fail('PARITY_MAP_INVALID_CAPABILITY_SLUG', `${JSON.stringify(slug)} is not a safe capability slug`)
  if (!isReferenceHash(expectedReferenceHash)) fail('PARITY_MAP_INVALID_REFERENCE_HASH', 'expectedReferenceHash must be a lowercase 64-hex sha256')
  const current = await readParityShard(mapDir, featureId)
  const applicability = current?.capability_applicability ?? (current?.feature_type === 'net-new' ? 'not-applicable' : 'required')
  if (applicability !== 'required' || hashCapabilityReference(current?.legacy_reference) !== expectedReferenceHash) {
    fail('PARITY_MAP_DECISION_CHANGED',
      `${featureId}'s decision changed while this capability research was in flight (now applicability=${applicability}, ` +
      `reference hash ${hashCapabilityReference(current?.legacy_reference).slice(0, 8)}… vs expected ${expectedReferenceHash.slice(0, 8)}…) — nothing was written; re-resolve the decision`)
  }
  return updateParityShard(mapDir, featureId, { capability_matrix: slug, capability_reference_hash: expectedReferenceHash })
}

// I/O (Task 5 round 2): record an operator's REJECTION of a discovery
// proposal. This is deliberately NOT an association and does not weaken
// associateCapabilityArticle's "ONLY association writer" invariant — it binds
// no article, writes no capability_reference_hash, and can never cause an
// article to be USED. Its only effect is to SUPPRESS a future proposal of
// that slug for that reference, whose failure direction is falling through to
// the research lane (safe), never consuming a wrong article (unsafe).
//
// That asymmetry is also why this needs no re-read-and-verify concurrency
// guard of the kind associateCapabilityArticle carries: that guard exists to
// stop an A-research worker BINDING slug/hash(A) after a concurrent A->B
// correction. Here the reference hash is supplied by the caller and STORED
// rather than acted on, so a stale hash simply produces a rejection row that
// matches no current reference and is inert (rejectedSlugsFor filters on an
// exact hash match).
//
// Idempotent: re-rejecting the same slug for the same reference is a no-op
// rather than a duplicate row, so a repeated --resume cannot grow the shard
// without bound.
export async function recordCapabilityDiscoveryRejection(mapDir, featureId, { slug, referenceHash }) {
  if (!isSafeCapabilitySlug(slug)) fail('PARITY_MAP_INVALID_CAPABILITY_SLUG', `${JSON.stringify(slug)} is not a safe capability slug`)
  if (!isReferenceHash(referenceHash)) fail('PARITY_MAP_INVALID_REFERENCE_HASH', 'referenceHash must be a lowercase 64-hex sha256')
  const current = await readParityShard(mapDir, featureId)
  const existing = current?.capability_discovery_rejections ?? []
  if (existing.some((r) => r.slug === slug && r.reference_hash === referenceHash)) return structuredClone(current)
  return updateParityShard(mapDir, featureId, {
    capability_discovery_rejections: [...existing, { slug, reference_hash: referenceHash }],
  })
}

// I/O: safe shared-slug demotion — removes ONLY the requested feature's complete
// association group, preserving every other field, and reports the remaining
// slug users from the same read. The caller deletes the article only when the
// remaining count is zero. An interrupted demote can leave an unassociated file,
// never a dangling association.
export async function removeCapabilityAssociationIfUnreferenced(mapDir, featureId, slug, { allowMissing = false } = {}) {
  const current = await readParityShard(mapDir, featureId)
  const bound = current?.capability_matrix
  if (bound !== slug && !(allowMissing && !bound)) {
    fail('PARITY_MAP_ASSOCIATION_MISMATCH', `${featureId} is bound to ${JSON.stringify(bound ?? null)}, not ${JSON.stringify(slug)} — nothing was removed`)
  }
  if (bound === slug) {
    const path = shardPathFor(mapDir, featureId)
    const entry = Object.fromEntries(Object.entries(current).filter(([k]) => !ASSOCIATION_FIELDS.includes(k)))
    validateEntry(entry, path)
    await writeJsonAtomic(path, { schema_version: PARITY_SHARD_SCHEMA_VERSION, feature_key: featureId, entry })
  }
  const all = await readAllParityShards(mapDir)
  const remaining = Object.entries(all.features).filter(([, e]) => e.capability_matrix === slug).map(([key]) => key).sort()
  return { remaining, entry: await readParityShard(mapDir, featureId) }
}
