// Pure layout tests (Task 6 of run-dir-sharding, ADR 0027 decision 4).
// partitionObjectsAggregate/assembleObjectsAggregate/validateObjectLayout do
// no I/O — Task 7 owns serializing a layout to manifest.json/metadata.json/
// shards/*.json. Three groups mirror the task brief's three TDD steps:
// legacy schema, sub-object-v1 schema, hard shard limits.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  partitionObjectsAggregate,
  assembleObjectsAggregate,
  validateObjectLayout,
} from '../../lib/object-provisioning/objectsLayout.mjs'
import { DEFAULT_OBJECTS_POLICY } from '../../lib/object-provisioning/objectsPolicy.mjs'
import { qualifiedObjectKey } from '../../lib/object-provisioning/objectsRepository.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const readFixture = (...segments) => JSON.parse(readFileSync(join(HERE, '..', ...segments), 'utf8'))

const legacyFixture = () => readFixture('fixtures', 'coverage-contract-v2', 'objects_to_create.json')
const matrixFixture = () => readFixture('fixtures', 'subObjectV1', 'matrix.json')

const entryBytes = (entry) => Buffer.byteLength(canonicalLeanJson(entry), 'utf8')

// The TRUE serialized byte size of an emitted shard — the same bytes a
// shard file would actually contain (Buffer.byteLength on the entries array
// itself, not a sum of each entry's own canonicalLeanJson bytes). Summing
// entryBytes() undercounts by 2: an array replaces every entry's own
// trailing "\n" with (n-1) "," separators plus the wrapping "[" "]" and one
// final "\n" — always 2 bytes more than the sum, regardless of n. This is
// the ground-truth measure every ceiling assertion below uses.
const trueShardBytes = (shard) => Buffer.byteLength(canonicalLeanJson(shard.entries), 'utf8')

// --- Step 1: legacy schema (strategy_objects/standalone_files/iteration_fixture_bindings) ---

describe('partitionObjectsAggregate / assembleObjectsAggregate — legacy schema', () => {
  it('round-trips the coverage-contract fixture through partition + assemble (deep equal)', () => {
    const aggregate = legacyFixture()
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    expect(assembleObjectsAggregate(layout)).toEqual(aggregate)
  })

  it('carries an arbitrary top-level key (seed_metadata) as unsharded metadata and preserves it on round trip', () => {
    const aggregate = { ...legacyFixture(), seed_metadata: { schema: 'legacy', note: 'from seed normalizer' } }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)

    expect(layout.metadata.seed_metadata).toEqual({ schema: 'legacy', note: 'from seed normalizer' })
    expect(layout.shards.some((shard) => shard.collection === 'seed_metadata')).toBe(false)
    expect(assembleObjectsAggregate(layout)).toEqual(aggregate)
  })

  it('declares a stable collection order independent of the input aggregate key order', () => {
    const layout = partitionObjectsAggregate(legacyFixture(), DEFAULT_OBJECTS_POLICY)
    expect(layout.collectionOrder).toEqual(['strategy_objects', 'standalone_files', 'iteration_fixture_bindings'])
  })

  it('emits namespaced (collection/key) identities resolvable for strategy_objects entries', () => {
    const layout = partitionObjectsAggregate(legacyFixture(), DEFAULT_OBJECTS_POLICY)
    const shard = layout.shards.find((s) => s.collection === 'strategy_objects')
    expect(qualifiedObjectKey('strategy_objects', shard.entries[0])).toBe('strategy_objects/QA-MetricType-Report')
  })

  it('chunks a large strategy_objects collection by canonical lean bytes, preserving order, none over the ceiling', () => {
    const entries = Array.from({ length: 40 }, (_, i) => ({
      name: `QA-Big-${i}`,
      object_type: 'report',
      notes: 'x'.repeat(2000),
    }))
    const aggregate = { standalone_files: [], strategy_objects: entries, iteration_fixture_bindings: [] }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    const shards = layout.shards.filter((s) => s.collection === 'strategy_objects')

    expect(shards.length).toBeGreaterThan(1)
    for (const shard of shards) {
      expect(trueShardBytes(shard)).toBeLessThanOrEqual(DEFAULT_OBJECTS_POLICY.ceilingBytes)
    }
    expect(shards.flatMap((s) => s.entries).map((e) => e.name)).toEqual(entries.map((e) => e.name))
    expect(assembleObjectsAggregate(layout)).toEqual(aggregate)
  })

  it('passes validateObjectLayout for a well-formed legacy layout', () => {
    const layout = partitionObjectsAggregate(legacyFixture(), DEFAULT_OBJECTS_POLICY)
    expect(validateObjectLayout(layout, DEFAULT_OBJECTS_POLICY)).toEqual({ ok: true, violations: [] })
  })

  // Fix A3 part 2 (Task 7, qa-browser-test friction fixes): `acceptance_fixture_bindings`
  // is a NEW top-level array objects_to_create.json may carry (see depClassifierBuilder.mjs
  // / fixtureCoverage.mjs), and a deliberate decision was made NOT to add it to
  // LEGACY_COLLECTIONS (see the comment there) — it rides through as ordinary top-level
  // metadata, exactly like `seed_metadata` above. This proves that decision round-trips
  // correctly: the array survives partition + assemble byte-for-byte, is never chunked
  // into its own shard, and collectionOrder is unaffected.
  it('carries a top-level acceptance_fixture_bindings array as unsharded metadata and preserves it on round trip', () => {
    const aggregate = {
      ...legacyFixture(),
      acceptance_fixture_bindings: [{ source_scenario_id: 'scenario-12', fixture_name: 'QA-Some-Fixture' }],
    }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)

    expect(layout.metadata.acceptance_fixture_bindings).toEqual(aggregate.acceptance_fixture_bindings)
    expect(layout.shards.some((shard) => shard.collection === 'acceptance_fixture_bindings')).toBe(false)
    expect(layout.collectionOrder).toEqual(['strategy_objects', 'standalone_files', 'iteration_fixture_bindings'])
    expect(assembleObjectsAggregate(layout)).toEqual(aggregate)
  })

  it('a clone entry round-trips partition→assemble with clone_of, clone_owner and source_object_id intact', () => {
    const clone = {
      name: 'RPT_NormalObjectPrompt__x36',
      object_type: 'report',
      source: 'clone',
      clone_of: 'RPT_NormalObjectPrompt',
      clone_owner: { scenario_id: 'scenario-36', surface: null },
      source_object_id: '0C8EF0EE9F4988A505BC08B2A2E1D2DD',
      depends_on: ['RPT_NormalObjectPrompt'],
      physical_base: 'RPT_NormalObjectPrompt__x36',
      aliases: [],
    }
    const aggregate = { standalone_files: [], strategy_objects: [clone], iteration_fixture_bindings: [] }
    const assembled = assembleObjectsAggregate(partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY))
    expect(assembled).toEqual(aggregate)
    expect(assembled.strategy_objects[0].clone_of).toBe('RPT_NormalObjectPrompt')
    expect(assembled.strategy_objects[0].clone_owner).toEqual({ scenario_id: 'scenario-36', surface: null })
    expect(assembled.strategy_objects[0].source_object_id).toBe('0C8EF0EE9F4988A505BC08B2A2E1D2DD')
  })
})

// --- Step 2: sub-object-v1 schema (objects[] and chapters[] chunked independently) ---

describe('partitionObjectsAggregate / assembleObjectsAggregate — sub-object-v1 schema', () => {
  it('round-trips the matrix fixture through partition + assemble (deep equal)', () => {
    const aggregate = matrixFixture()
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    expect(assembleObjectsAggregate(layout)).toEqual(aggregate)
  })

  it('declares objects then chapters as the stable collection order and chunks each independently', () => {
    const layout = partitionObjectsAggregate(matrixFixture(), DEFAULT_OBJECTS_POLICY)
    expect(layout.collectionOrder).toEqual(['objects', 'chapters'])
    expect(layout.shards.some((s) => s.collection === 'objects')).toBe(true)
    expect(layout.shards.some((s) => s.collection === 'chapters')).toBe(true)
  })

  it('routes every non-chunked top-level key — including an unknown future one — to metadata and survives round trip', () => {
    const aggregate = { ...matrixFixture(), some_future_field: { nested: true } }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)

    for (const key of [
      'feature', 'title', 'description', 'schema_version', 'environment',
      'source_matrix', 'conventions', 'deferred', 'open_questions', 'some_future_field',
    ]) {
      expect(layout.metadata[key]).toEqual(aggregate[key])
    }
    expect(layout.metadata).not.toHaveProperty('objects')
    expect(layout.metadata).not.toHaveProperty('chapters')
    expect(assembleObjectsAggregate(layout)).toEqual(aggregate)
  })

  it('emits id-namespaced identities for objects[] entries', () => {
    const layout = partitionObjectsAggregate(matrixFixture(), DEFAULT_OBJECTS_POLICY)
    const dashboard = layout.shards
      .filter((s) => s.collection === 'objects')
      .flatMap((s) => s.entries)
      .find((entry) => entry.id === 'DB1')
    expect(qualifiedObjectKey('objects', dashboard)).toBe('objects/DB1')
  })

  it('passes validateObjectLayout for a well-formed matrix layout', () => {
    const layout = partitionObjectsAggregate(matrixFixture(), DEFAULT_OBJECTS_POLICY)
    expect(validateObjectLayout(layout, DEFAULT_OBJECTS_POLICY)).toEqual({ ok: true, violations: [] })
  })
})

// --- Step 3: hard shard limits (48 KiB target / 64 KiB ceiling) ---

describe('partitionObjectsAggregate — hard shard limits', () => {
  it('throws OBJECT_SHARD_ENTRY_TOO_LARGE with the qualified identity for a single entry above the 64 KiB ceiling', () => {
    const oversized = { name: 'QA-Oversized', object_type: 'report', notes: 'x'.repeat(70 * 1024) }
    const aggregate = { standalone_files: [], strategy_objects: [oversized], iteration_fixture_bindings: [] }

    expect.assertions(2)
    try {
      partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    } catch (err) {
      expect(err.code).toBe('OBJECT_SHARD_ENTRY_TOO_LARGE')
      expect(err.identity).toBe('strategy_objects/QA-Oversized')
    }
  })

  it('never emits a shard above the 64 KiB hard ceiling, even with many entries near the 48 KiB target', () => {
    const entries = Array.from({ length: 30 }, (_, i) => ({
      name: `QA-Mid-${i}`,
      object_type: 'report',
      notes: 'y'.repeat(10 * 1024),
    }))
    const aggregate = { standalone_files: [], strategy_objects: entries, iteration_fixture_bindings: [] }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)

    for (const shard of layout.shards) {
      expect(trueShardBytes(shard)).toBeLessThanOrEqual(DEFAULT_OBJECTS_POLICY.ceilingBytes)
    }
  })

  it('splits before a shard would cross the 48 KiB target rather than overshooting it', () => {
    const entries = Array.from({ length: 6 }, (_, i) => ({
      name: `QA-T-${i}`,
      object_type: 'report',
      notes: 'z'.repeat(10 * 1024),
    }))
    const aggregate = { standalone_files: [], strategy_objects: entries, iteration_fixture_bindings: [] }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    const shards = layout.shards.filter((s) => s.collection === 'strategy_objects')

    expect(shards.length).toBeGreaterThan(1)
    expect(shards[0].entries.length).toBeLessThan(entries.length)
    for (const shard of shards) {
      expect(trueShardBytes(shard)).toBeLessThanOrEqual(DEFAULT_OBJECTS_POLICY.targetBytes)
    }
  })

  it('allows a single entry between target and ceiling to occupy its own shard rather than throwing', () => {
    const overTarget = { name: 'QA-OverTarget', object_type: 'report', notes: 'a'.repeat(55 * 1024) }
    const small = { name: 'QA-Small', object_type: 'report', notes: 'b'.repeat(100) }
    const aggregate = { standalone_files: [], strategy_objects: [small, overTarget, small], iteration_fixture_bindings: [] }

    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    const shards = layout.shards.filter((s) => s.collection === 'strategy_objects')
    const isolatedShard = shards.find((s) => s.entries.some((e) => e.name === 'QA-OverTarget'))

    expect(isolatedShard.entries).toHaveLength(1)
    expect(assembleObjectsAggregate(layout)).toEqual(aggregate)
  })

  it('validateObjectLayout reports shard_ceiling_exceeded for a hand-built layout that violates the hard ceiling', () => {
    const hugeEntry = { name: 'QA-Huge', object_type: 'report', notes: 'w'.repeat(40 * 1024) }
    const layout = {
      schema: 'legacy',
      collectionOrder: ['strategy_objects', 'standalone_files', 'iteration_fixture_bindings'],
      metadata: {},
      shards: [{ collection: 'strategy_objects', chunk: 1, entries: [hugeEntry, hugeEntry] }],
    }

    const result = validateObjectLayout(layout, DEFAULT_OBJECTS_POLICY)
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'shard_ceiling_exceeded')).toBe(true)
  })
})

// --- Reviewer fix: hard ceiling must hold on TRUE serialized shard bytes,
// not a sum of each entry's own canonicalLeanJson bytes. An array replaces
// n entries' own trailing "\n" with (n-1) "," + "[" "]" + one final "\n" —
// always +2 bytes vs. the sum, so a lone entry sized exactly at the ceiling
// by its own bytes produces a single-entry shard 2 bytes OVER the ceiling.
// These tests hit the exact byte boundary via canonicalLeanJson directly —
// no dependence on the internal formula being correct, only on the
// module's actual output.

describe('partitionObjectsAggregate — exact hard-ceiling boundary (true serialized shard bytes)', () => {
  const buildEntry = (notesLength) => ({ name: 'QA-Edge', object_type: 'report', notes: 'a'.repeat(notesLength) })
  // wrappedBytesFor grows by exactly 1 byte per extra ASCII 'a' character, so the
  // notesLength for any target wrapped-byte size is solved directly, not searched.
  const wrappedBytesFor = (notesLength) => Buffer.byteLength(canonicalLeanJson([buildEntry(notesLength)]), 'utf8')
  const overheadBytes = wrappedBytesFor(0)
  const entryWithWrappedBytes = (targetWrappedBytes) => buildEntry(targetWrappedBytes - overheadBytes)

  it('(a) allows a single entry whose own single-entry-shard bytes are exactly the 64 KiB ceiling', () => {
    const entry = entryWithWrappedBytes(DEFAULT_OBJECTS_POLICY.ceilingBytes)
    expect(Buffer.byteLength(canonicalLeanJson([entry]), 'utf8')).toBe(DEFAULT_OBJECTS_POLICY.ceilingBytes)

    const aggregate = { standalone_files: [], strategy_objects: [entry], iteration_fixture_bindings: [] }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    const shard = layout.shards.find((s) => s.collection === 'strategy_objects')

    expect(shard.entries).toHaveLength(1)
    expect(trueShardBytes(shard)).toBe(DEFAULT_OBJECTS_POLICY.ceilingBytes)
  })

  it('(b) throws OBJECT_SHARD_ENTRY_TOO_LARGE with the qualified identity 1 byte over the ceiling', () => {
    const entry = entryWithWrappedBytes(DEFAULT_OBJECTS_POLICY.ceilingBytes + 1)
    expect(Buffer.byteLength(canonicalLeanJson([entry]), 'utf8')).toBe(DEFAULT_OBJECTS_POLICY.ceilingBytes + 1)
    const aggregate = { standalone_files: [], strategy_objects: [entry], iteration_fixture_bindings: [] }

    expect.assertions(4) // 1 boundary-construction sanity check above + 3 inside the catch below
    try {
      partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    } catch (err) {
      expect(err.code).toBe('OBJECT_SHARD_ENTRY_TOO_LARGE')
      expect(err.identity).toBe('strategy_objects/QA-Edge')
      expect(err.bytes).toBeGreaterThan(DEFAULT_OBJECTS_POLICY.ceilingBytes)
    }
  })

  it('(b) throws OBJECT_SHARD_ENTRY_TOO_LARGE for the exact reported repro — 2 bytes over the ceiling', () => {
    const entry = entryWithWrappedBytes(DEFAULT_OBJECTS_POLICY.ceilingBytes + 2)
    expect(Buffer.byteLength(canonicalLeanJson([entry]), 'utf8')).toBe(DEFAULT_OBJECTS_POLICY.ceilingBytes + 2)
    const aggregate = { standalone_files: [], strategy_objects: [entry], iteration_fixture_bindings: [] }

    expect.assertions(3) // 1 boundary-construction sanity check above + 2 inside the catch below
    try {
      partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    } catch (err) {
      expect(err.code).toBe('OBJECT_SHARD_ENTRY_TOO_LARGE')
      expect(err.identity).toBe('strategy_objects/QA-Edge')
    }
  })

  it('(c) every emitted shard from a target-packed multi-entry collection stays at/under the TRUE 64 KiB ceiling', () => {
    const entries = Array.from({ length: 25 }, (_, i) => ({
      name: `QA-Pack-${i}`,
      object_type: 'report',
      notes: 'p'.repeat(4000),
    }))
    const aggregate = { standalone_files: [], strategy_objects: entries, iteration_fixture_bindings: [] }
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)

    expect(layout.shards.length).toBeGreaterThan(1)
    for (const shard of layout.shards) {
      expect(trueShardBytes(shard)).toBeLessThanOrEqual(DEFAULT_OBJECTS_POLICY.ceilingBytes)
    }
  })

  it('validateObjectLayout applies the same TRUE-bytes ceiling rule as the partitioner (2-byte-over solo entry)', () => {
    const entry = entryWithWrappedBytes(DEFAULT_OBJECTS_POLICY.ceilingBytes + 2)
    const layout = {
      schema: 'legacy',
      collectionOrder: ['strategy_objects', 'standalone_files', 'iteration_fixture_bindings'],
      metadata: {},
      shards: [{ collection: 'strategy_objects', chunk: 1, entries: [entry] }],
    }

    const result = validateObjectLayout(layout, DEFAULT_OBJECTS_POLICY)
    expect(result.ok).toBe(false)
    expect(result.violations.some((v) => v.kind === 'shard_ceiling_exceeded')).toBe(true)
  })
})

// --- Reviewer fix (Minor 2): a non-array value at a known collection key
// must never silently vanish from both metadata and shards on round trip.

describe('partitionObjectsAggregate — non-array collection value', () => {
  it('throws OBJECT_COLLECTION_NOT_ARRAY instead of silently dropping a non-array collection value', () => {
    const aggregate = { standalone_files: [], strategy_objects: 'not-an-array', iteration_fixture_bindings: [] }
    expect(() => partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)).toThrow(/OBJECT_COLLECTION_NOT_ARRAY/)
  })

  it('throws OBJECT_COLLECTION_NOT_ARRAY for an explicit null at a collection key (not the same as absent)', () => {
    const aggregate = { standalone_files: [], strategy_objects: null, iteration_fixture_bindings: [] }
    expect(() => partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)).toThrow(/OBJECT_COLLECTION_NOT_ARRAY/)
  })

  it('treats a genuinely absent collection key as empty — undefined is fine, unlike null/non-array', () => {
    const aggregate = { standalone_files: [], iteration_fixture_bindings: [] } // strategy_objects key absent
    const layout = partitionObjectsAggregate(aggregate, DEFAULT_OBJECTS_POLICY)
    expect(layout.shards.some((s) => s.collection === 'strategy_objects')).toBe(false)
    expect(assembleObjectsAggregate(layout).strategy_objects).toEqual([])
  })
})
