// Pure: schema-aware object shard layout (Task 6 of run-dir-sharding, ADR
// 0027 decision 4). No I/O — partitionObjectsAggregate/assembleObjectsAggregate/
// validateObjectLayout operate purely on in-memory aggregate <-> layout
// values. Task 7 (the store) is the only place that serializes a layout to
// manifest.json/metadata.json/shards/*.json; this module decides WHAT goes
// where and HOW BIG each chunk is.
//
// Two aggregate schemas, each with its own stable, fixed collection order (see
// plan-shared-context.md's on-disk contract): legacy = strategy_objects[],
// standalone_files[], iteration_fixture_bindings[]; sub-object-v1 = objects[],
// chapters[]. Every other top-level key (seed_metadata, typed_index, warnings,
// feature, …) is opaque metadata this module never inspects, only carries through.

import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'
import { qualifiedObjectKey } from './objectsRepository.mjs'
import { objectsError } from './objectsErrors.mjs'
import { DEFAULT_OBJECTS_POLICY } from './objectsPolicy.mjs'

// Fix A3 part 2 (Task 7 of qa-browser-test friction fixes — unrelated to "Task 7" in the
// header comment above, which is run-dir-sharding's OWN numbering for the store module):
// deliberately NOT joining `acceptance_fixture_bindings` to this list. It rides through as
// ordinary top-level metadata (like `seed_metadata`/`warnings`/`typed_index`) rather than a
// declared, chunked collection — round-trips correctly today via the existing
// carry-through-arbitrary-keys path (see objectsLayout.test.mjs's round-trip proof), and its
// per-entry footprint (source_scenario_id + fixture_name + optional surface) and expected
// volume (bounded by zero-iteration scenario count, and OPTIONAL per scenario) don't
// currently justify the size-bounded sharding the declared collections get. Promoting it to
// a first-class collection is a trivial follow-up if that ever changes.
const LEGACY_COLLECTIONS = ['strategy_objects', 'standalone_files', 'iteration_fixture_bindings']
const SUB_OBJECT_V1_COLLECTIONS = ['objects', 'chapters']

// Collections whose entries carry a resolvable name/id identity via
// qualifiedObjectKey; others (iteration_fixture_bindings/chapters, keyed by
// other fields) fall back to a positional JSON-pointer-style identity.
const IDENTITY_COLLECTIONS = new Set(['strategy_objects', 'standalone_files', 'objects'])

function schemaOf(aggregate) {
  return isSubObjectV1(aggregate) ? 'sub-object-v1' : 'legacy'
}
function collectionOrderFor(schema) {
  return schema === 'sub-object-v1' ? SUB_OBJECT_V1_COLLECTIONS : LEGACY_COLLECTIONS
}

// Pure: the identity reported in shard errors/violations — the same
// `<collection>/<key>` form resolveQualifiedObject consumes, or the fallback above.
function entryIdentity(collection, entry, index) {
  if (IDENTITY_COLLECTIONS.has(collection) && entry && typeof entry === 'object') {
    return qualifiedObjectKey(collection, entry)
  }
  return `${collection}[${index}]`
}

// Pure: UTF-8 bytes of `entry`'s OWN canonical lean JSON — an approximate
// per-entry unit used only for the (soft) 48 KiB target split point. Never
// compared against the hard ceiling; see entriesBytes for why.
function entryBytes(entry) {
  return Buffer.byteLength(canonicalLeanJson(entry), 'utf8')
}

// Pure: the TRUE canonical serialized bytes of `entries` as the JSON array
// a shard file actually contains — NOT the same as summing entryBytes over
// each entry. An array replaces every entry's own trailing "\n" with (n-1)
// "," separators plus wrapping "[" "]" and one final "\n": always 2 bytes
// MORE than that sum, for any n >= 1. Sole ground truth the hard ceiling is
// measured against, here and in validateObjectLayout.
function entriesBytes(entries) {
  return entries.length === 0 ? 0 : Buffer.byteLength(canonicalLeanJson(entries), 'utf8')
}

function tooLargeError(collection, entry, index, policy) {
  const identity = entryIdentity(collection, entry, index)
  const bytes = entriesBytes([entry])
  return objectsError(
    'OBJECT_SHARD_ENTRY_TOO_LARGE',
    `entry "${identity}" is ${bytes} canonical bytes as a single-entry shard, above the ${policy.ceilingBytes}-byte hard shard ceiling`,
    { identity, collection, bytes, ceilingBytes: policy.ceilingBytes },
  )
}

// Pure: greedily bin-pack `entries` into ordered chunks, never splitting an
// entry, preserving input order, splitting once the next entry would push a
// chunk past policy.targetBytes (an entry over target alone gets its own
// chunk). Throws OBJECT_SHARD_ENTRY_TOO_LARGE when an entry, wrapped alone
// in its own single-entry shard (entriesBytes([entry]), the true size —
// NOT the entry's own bytes), exceeds the hard ceiling.
function chunkEntries(collection, entries, policy) {
  const chunks = []
  let current = []
  let currentBytes = 0
  entries.forEach((entry, index) => {
    if (entriesBytes([entry]) > policy.ceilingBytes) throw tooLargeError(collection, entry, index, policy)
    const bytes = entryBytes(entry)
    if (current.length > 0 && currentBytes + bytes > policy.targetBytes) {
      chunks.push(current)
      current = []
      currentBytes = 0
    }
    current.push(entry)
    currentBytes += bytes
  })
  if (current.length > 0) chunks.push(current)
  return chunks
}

// Pure: the entries of `collection` on `aggregate`. An absent key defaults to
// empty; any present non-array value throws rather than silently vanishing
// from both metadata (filtered out as a collection key) and shards.
function collectionEntries(aggregate, collection) {
  const value = aggregate[collection]
  if (value === undefined) return []
  if (Array.isArray(value)) return value
  throw objectsError(
    'OBJECT_COLLECTION_NOT_ARRAY',
    `aggregate key "${collection}" must be an array to be sharded, got ${value === null ? 'null' : typeof value}`,
    { collection, type: value === null ? 'null' : typeof value },
  )
}

/**
 * Pure: partition `aggregate` into a schema-aware layout — one shard per
 * size-bounded chunk of each collection array, plus every other top-level key
 * carried verbatim as metadata. Throws (see chunkEntries/collectionEntries).
 * @returns {{ schema: string, policy: object, collectionOrder: string[], metadata: object,
 *             shards: Array<{ collection: string, chunk: number, entries: any[] }> }}
 */
export function partitionObjectsAggregate(aggregate, policy = DEFAULT_OBJECTS_POLICY) {
  const schema = schemaOf(aggregate)
  const collectionOrder = collectionOrderFor(schema)
  const collectionSet = new Set(collectionOrder)

  const metadata = Object.fromEntries(
    Object.entries(aggregate).filter(([key]) => !collectionSet.has(key)),
  )

  const shards = collectionOrder.flatMap((collection) => {
    const entries = collectionEntries(aggregate, collection)
    return chunkEntries(collection, entries, policy).map((chunk, i) => ({
      collection, chunk: i + 1, entries: chunk,
    }))
  })

  return { schema, policy, collectionOrder, metadata, shards }
}

/**
 * Pure: reassemble the exact aggregate `partitionObjectsAggregate` derived
 * `layout` from — every collection's shards concatenated in ascending chunk
 * order, spread over `layout.metadata`. The manifest mapping owns this
 * reconstruction, not any filename — Task 7 only persists that mapping.
 */
export function assembleObjectsAggregate(layout) {
  const byCollection = new Map()
  for (const shard of layout.shards) {
    byCollection.set(shard.collection, [...(byCollection.get(shard.collection) || []), shard])
  }

  const collections = Object.fromEntries(
    layout.collectionOrder.map((collection) => {
      const ordered = (byCollection.get(collection) || []).slice().sort((a, b) => a.chunk - b.chunk)
      return [collection, ordered.flatMap((shard) => shard.entries)]
    }),
  )

  return { ...layout.metadata, ...collections }
}

function metadataViolations(layout, collectionSet) {
  const metadata = layout?.metadata && typeof layout.metadata === 'object' ? layout.metadata : {}
  return Object.keys(metadata)
    .filter((key) => collectionSet.has(key))
    .map((key) => ({ kind: 'metadata_collection_collision', detail: { key } }))
}

function shardEntryViolations(shard, policy) {
  return (shard.entries || []).flatMap((entry, index) => {
    const bytes = entriesBytes([entry])
    return bytes > policy.ceilingBytes
      ? [{ kind: 'entry_too_large', detail: { identity: entryIdentity(shard.collection, entry, index), bytes, ceilingBytes: policy.ceilingBytes } }]
      : []
  })
}

function shardViolations(shards, collectionSet, policy) {
  return shards.flatMap((shard) => {
    const declared = collectionSet.has(shard.collection)
      ? []
      : [{ kind: 'shard_collection_not_declared', detail: { collection: shard.collection } }]
    const nonEmpty = Array.isArray(shard.entries) && shard.entries.length > 0
      ? []
      : [{ kind: 'empty_shard', detail: { collection: shard.collection, chunk: shard.chunk } }]
    const bytes = entriesBytes(shard.entries || [])
    const ceiling = bytes > policy.ceilingBytes
      ? [{ kind: 'shard_ceiling_exceeded', detail: { collection: shard.collection, chunk: shard.chunk, bytes, ceilingBytes: policy.ceilingBytes } }]
      : []
    return [...declared, ...nonEmpty, ...ceiling, ...shardEntryViolations(shard, policy)]
  })
}

function chunkSequenceViolations(collectionOrder, shards) {
  const chunksByCollection = new Map()
  for (const shard of shards) {
    chunksByCollection.set(shard.collection, [...(chunksByCollection.get(shard.collection) || []), shard.chunk])
  }
  return collectionOrder.flatMap((collection) => {
    const chunks = (chunksByCollection.get(collection) || []).slice().sort((a, b) => a - b)
    return chunks.flatMap((chunk, index) =>
      (chunk === index + 1 ? [] : [{ kind: 'chunk_sequence_gap', detail: { collection, chunks } }]))
  })
}

/**
 * Pure: structural + size-policy validation of `layout` — usable on any
 * layout value, not only one `partitionObjectsAggregate` just produced (a
 * future store re-validates a layout loaded from manifest.json + shards).
 * Never throws; mirrors coverageValidator.mjs's `{ ok, violations }` shape.
 */
export function validateObjectLayout(layout, policy = DEFAULT_OBJECTS_POLICY) {
  const collectionOrder = Array.isArray(layout?.collectionOrder) ? layout.collectionOrder : []
  const collectionSet = new Set(collectionOrder)
  const shards = Array.isArray(layout?.shards) ? layout.shards : []

  const violations = [
    ...metadataViolations(layout, collectionSet),
    ...shardViolations(shards, collectionSet, policy),
    ...chunkSequenceViolations(collectionOrder, shards),
  ]

  return { ok: violations.length === 0, violations }
}
