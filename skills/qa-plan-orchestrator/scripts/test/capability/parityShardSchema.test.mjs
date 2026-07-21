// Characterization test for the parity-shard schema-validation leaf extracted
// out of parityMapStore.mjs (batch-1 decomposition). This is the fail-closed
// document/entry shape check parityMapStore.mjs's readParityShard/
// updateParityShard delegate to — pinned here directly against the new
// module's own public export surface so the extraction has a dedicated,
// independently-runnable characterization instead of relying solely on
// parityMapStore.test.mjs's indirect coverage.
import { describe, it, expect } from 'vitest'
import { PARITY_SHARD_SCHEMA_VERSION, validateShardDocument, validateEntry } from '../../lib/capability/parityShardSchema.mjs'

describe('PARITY_SHARD_SCHEMA_VERSION', () => {
  it('is the pinned schema version constant', () => {
    expect(PARITY_SHARD_SCHEMA_VERSION).toBe(1)
  })
})

describe('validateShardDocument — root document shape', () => {
  it('returns the entry for a well-formed document', () => {
    const doc = { schema_version: 1, feature_key: 'BCIN-1', entry: { feature_type: 'net-new' } }
    expect(validateShardDocument(doc, 'BCIN-1', '/m/BCIN-1.json')).toEqual({ feature_type: 'net-new' })
  })
  it.each([
    ['array root', []],
    ['scalar root', 'nope'],
    ['null root', null],
  ])('rejects a %s', (_label, doc) => {
    expect(() => validateShardDocument(doc, 'BCIN-1', '/m/BCIN-1.json')).toThrow(/PARITY_MAP_SHARD_MALFORMED/)
  })
  it('rejects a schema_version mismatch', () => {
    const doc = { schema_version: 99, feature_key: 'BCIN-1', entry: {} }
    expect(() => validateShardDocument(doc, 'BCIN-1', '/m/BCIN-1.json')).toThrow(/PARITY_MAP_SHARD_SCHEMA_VERSION/)
  })
  it('rejects a feature_key mismatch against the filename it was read from', () => {
    const doc = { schema_version: 1, feature_key: 'OTHER', entry: {} }
    expect(() => validateShardDocument(doc, 'BCIN-1', '/m/BCIN-1.json')).toThrow(/PARITY_MAP_SHARD_KEY_MISMATCH/)
  })
  it('rejects a non-object entry', () => {
    const doc = { schema_version: 1, feature_key: 'BCIN-1', entry: [] }
    expect(() => validateShardDocument(doc, 'BCIN-1', '/m/BCIN-1.json')).toThrow(/PARITY_MAP_SHARD_MALFORMED/)
  })
})

describe('validateEntry — known-field enums/types', () => {
  it('accepts an empty entry (all fields optional)', () => {
    expect(() => validateEntry({}, '/m/BCIN-1.json')).not.toThrow()
  })
  it('rejects an invalid feature_type', () => {
    expect(() => validateEntry({ feature_type: 'bogus' }, '/m/x.json')).toThrow(/PARITY_MAP_INVALID_FEATURE_TYPE/)
  })
  it('rejects an invalid capability_applicability', () => {
    expect(() => validateEntry({ capability_applicability: 'maybe' }, '/m/x.json')).toThrow(/PARITY_MAP_INVALID_APPLICABILITY/)
  })
  it('rejects a non-string legacy_reference', () => {
    expect(() => validateEntry({ legacy_reference: 42 }, '/m/x.json')).toThrow(/PARITY_MAP_INVALID_REFERENCE/)
  })
  it('rejects an unsafe capability_matrix slug', () => {
    expect(() => validateEntry({ capability_matrix: '../evil' }, '/m/x.json')).toThrow(/PARITY_MAP_INVALID_CAPABILITY_SLUG/)
  })
  it('rejects a malformed capability_reference_hash', () => {
    expect(() => validateEntry({ capability_reference_hash: 'beef' }, '/m/x.json')).toThrow(/PARITY_MAP_INVALID_REFERENCE_HASH/)
  })
  it('rejects a malformed capability_discovery_rejections array', () => {
    expect(() => validateEntry({ capability_discovery_rejections: 'nope' }, '/m/x.json')).toThrow(/PARITY_MAP_INVALID_DISCOVERY_REJECTIONS/)
  })
})
