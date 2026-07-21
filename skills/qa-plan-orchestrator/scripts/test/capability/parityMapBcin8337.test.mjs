// ADR 0025 §6: the parity map is per-feature SHARDS, not a single document —
// BCIN-8337's entry now lives at references/parity-map/BCIN-8337.json. This
// test is the one legitimate reader of a COMMITTED shard: it reads by
// explicit literal path (readFileSync + JSON.parse), never through
// resolveParityMapDir(process.env) / the store — read-only, no writes, no
// store call (test-setup/parity-map-isolation.mjs's guard is about writes
// through the store; this file never goes near it).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashCapabilityReference } from '../../lib/featureRouting/featureTypeRouting.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SHARD_PATH = resolve(SKILL_ROOT, 'references', 'parity-map', 'BCIN-8337.json')
const SHARD = JSON.parse(readFileSync(SHARD_PATH, 'utf8'))

describe('parity-map/BCIN-8337.json shard (criterion 6)', () => {
  it('is schema_version 1 filed under its own feature_key', () => {
    expect(SHARD.schema_version).toBe(1)
    expect(SHARD.feature_key).toBe('BCIN-8337')
  })

  it('is a parity-port with a non-null legacy_reference', () => {
    const entry = SHARD.entry
    expect(entry).toBeTruthy()
    expect(entry.feature_type).toBe('parity-port')
    expect(entry.legacy_reference).toBeTruthy()
  })

  it('has capability_applicability required (the SOLE behavioral gate, ADR 0025)', () => {
    expect(SHARD.entry.capability_applicability).toBe('required')
  })

  it('points at the capability-matrix-advanced-sort article', () => {
    expect(SHARD.entry.capability_matrix).toBe('capability-matrix-advanced-sort')
  })

  it('lists legacy citation sources', () => {
    expect(Array.isArray(SHARD.entry.sources)).toBe(true)
    expect(SHARD.entry.sources.length).toBeGreaterThan(0)
  })

  // The association is BOUND to its researched reference (revision 22 /
  // parityMapStore.mjs): capability_reference_hash is exactly the sha256 of
  // the normalized legacy_reference it was researched from, so drift on
  // either side (a hand-edited slug, or a corrected reference) is detectable
  // rather than silently trusted.
  it('capability_reference_hash is a 64-hex sha256 bound to legacy_reference', () => {
    const entry = SHARD.entry
    expect(entry.capability_reference_hash).toMatch(/^[a-f0-9]{64}$/)
    expect(entry.capability_reference_hash).toBe(hashCapabilityReference(entry.legacy_reference))
  })
})
