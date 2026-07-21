// Item 1 (plan 2026-07-16 v5, ADR 0025 §6): the parity map is per-feature SHARDS
// at references/parity-map/<KEY>.json, injectable via FQPO_PARITY_MAP_DIR, with
// NO lock — parallel feature runs write different files. This store is the single
// fail-closed schema-validating read/update boundary; every write is a
// writeJsonAtomic read-modify-write.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, chmodSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  resolveParityMapDir,
  readParityShard,
  readAllParityShards,
  updateParityShard,
  persistFeatureDecision,
  associateCapabilityArticle,
  recordCapabilityDiscoveryRejection,
  removeCapabilityAssociationIfUnreferenced,
  shardPathFor,
} from '../../lib/capability/parityMapStore.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/featureTypeRouting.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'parity-shards-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.restoreAllMocks() })

const writeShard = (key, entry, { schema_version = 1 } = {}) =>
  writeFileSync(shardPathFor(dir, key), JSON.stringify({ schema_version, feature_key: key, entry }, null, 2))
const writeRaw = (key, text) => writeFileSync(join(dir, `${key}.json`), text)
const readRaw = (key) => readFileSync(join(dir, `${key}.json`), 'utf8')

describe('resolveParityMapDir — injectable (FQPO_PARITY_MAP_DIR)', () => {
  it('honors the env override', () => {
    expect(resolveParityMapDir({ FQPO_PARITY_MAP_DIR: '/tmp/x' })).toBe('/tmp/x')
  })
  it('defaults to the committed shard directory under the skill root', () => {
    expect(resolveParityMapDir({})).toMatch(/skills\/qa-plan-orchestrator\/references\/parity-map$/)
  })
})

describe('shardPathFor — one file per feature, no traversal', () => {
  it('maps a feature key to <dir>/<KEY>.json', () => {
    expect(shardPathFor('/m', 'BCIN-8337')).toBe('/m/BCIN-8337.json')
  })
  // The NUL case is written as a \u0000 ESCAPE, never as a raw byte: a literal
  // NUL makes this file binary to git and grep, so its diff renders as
  // "Bin 0 -> N bytes" and it stops being reviewable in a PR.
  it.each(['../escape', 'a/b', '', 'has space', '.', 'x\u0000y'])('rejects the unsafe key %j', (key) => {
    expect(() => shardPathFor('/m', key)).toThrow(/PARITY_MAP_INVALID_FEATURE_KEY/)
  })
})

describe('readParityShard', () => {
  it('returns null for an unmapped feature (the expected common case)', async () => {
    expect(await readParityShard(dir, 'BCIN-1')).toBeNull()
  })
  it('returns null when the shard directory itself does not exist', async () => {
    expect(await readParityShard(join(dir, 'nope'), 'BCIN-1')).toBeNull()
  })
  it('reads a valid shard entry', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'Dev Sorting' })
    expect(await readParityShard(dir, 'BCIN-8337')).toEqual({ feature_type: 'parity-port', legacy_reference: 'Dev Sorting' })
  })
  it.each([
    ['corrupt JSON', '{not json'],
    ['array root', '[]'],
    ['scalar root', '"nope"'],
    ['missing entry', '{"schema_version":1,"feature_key":"BCIN-9"}'],
    ['entry is an array', '{"schema_version":1,"feature_key":"BCIN-9","entry":[]}'],
    ['entry is scalar', '{"schema_version":1,"feature_key":"BCIN-9","entry":3}'],
    ['feature_key mismatch', '{"schema_version":1,"feature_key":"OTHER-1","entry":{}}'],
    ['unknown schema_version', '{"schema_version":99,"feature_key":"BCIN-9","entry":{}}'],
    ['invalid feature_type', '{"schema_version":1,"feature_key":"BCIN-9","entry":{"feature_type":"parity-map"}}'],
    ['invalid applicability', '{"schema_version":1,"feature_key":"BCIN-9","entry":{"feature_type":"enhancement","capability_applicability":"maybe"}}'],
    ['malformed reference hash', '{"schema_version":1,"feature_key":"BCIN-9","entry":{"capability_reference_hash":"beef"}}'],
    ['uppercase reference hash', `{"schema_version":1,"feature_key":"BCIN-9","entry":{"capability_reference_hash":"${'A'.repeat(64)}"}}`],
    ['unsafe capability slug', '{"schema_version":1,"feature_key":"BCIN-9","entry":{"capability_matrix":"../../etc/passwd"}}'],
  ])('FAILS CLOSED on %s — never degrades to unmapped', async (_label, raw) => {
    writeRaw('BCIN-9', raw)
    await expect(readParityShard(dir, 'BCIN-9')).rejects.toThrow(/PARITY_MAP_/)
  })
  it('fails closed on a non-ENOENT read fault (EACCES), never degrading to null', async () => {
    writeShard('BCIN-7', { feature_type: 'net-new' })
    chmodSync(join(dir, 'BCIN-7.json'), 0o000)
    try {
      await expect(readParityShard(dir, 'BCIN-7')).rejects.toThrow(/PARITY_MAP_/)
    } finally {
      chmodSync(join(dir, 'BCIN-7.json'), 0o644)
    }
  })
  it('preserves additive unknown fields (ADR 0019 compatibility)', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'x', sources: ['KB1'], future_field: { a: 1 } })
    expect(await readParityShard(dir, 'BCIN-8337')).toMatchObject({ sources: ['KB1'], future_field: { a: 1 } })
  })
})

describe('readAllParityShards — whole-map read for back-testing', () => {
  it('assembles every shard into a features map', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'a' })
    writeShard('BCIN-2', { feature_type: 'net-new' })
    expect(await readAllParityShards(dir)).toEqual({
      features: { 'BCIN-1': { feature_type: 'parity-port', legacy_reference: 'a' }, 'BCIN-2': { feature_type: 'net-new' } },
    })
  })
  it('returns an empty features map for an absent directory', async () => {
    expect(await readAllParityShards(join(dir, 'nope'))).toEqual({ features: {} })
  })
  it('ignores non-.json files but fails closed on a corrupt shard', async () => {
    writeShard('BCIN-1', { feature_type: 'net-new' })
    writeFileSync(join(dir, 'README.md'), '# notes')
    expect(Object.keys((await readAllParityShards(dir)).features)).toEqual(['BCIN-1'])
    writeRaw('BCIN-2', '{broken')
    await expect(readAllParityShards(dir)).rejects.toThrow(/PARITY_MAP_/)
  })
})

describe('updateParityShard — atomic read-modify-write, additive merge', () => {
  it('creates the shard (and its directory) and returns the exact committed entry', async () => {
    const target = join(dir, 'nested')
    const committed = await updateParityShard(target, 'BCIN-1', { feature_type: 'net-new' })
    expect(committed).toEqual({ feature_type: 'net-new' })
    expect(JSON.parse(readFileSync(join(target, 'BCIN-1.json'), 'utf8'))).toEqual(
      { schema_version: 1, feature_key: 'BCIN-1', entry: { feature_type: 'net-new' } })
  })
  it('merges additively — a decision re-persist never drops the capability association', async () => {
    writeShard('BCIN-8337', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: 'cap-a', sources: ['KB1'] })
    const committed = await updateParityShard(dir, 'BCIN-8337', { capability_applicability: 'required' })
    expect(committed).toMatchObject({ capability_matrix: 'cap-a', sources: ['KB1'], capability_applicability: 'required' })
  })
  it('returns a defensive copy — mutating the result does not affect disk', async () => {
    const committed = await updateParityShard(dir, 'BCIN-1', { feature_type: 'net-new' })
    committed.feature_type = 'tampered'
    expect(await readParityShard(dir, 'BCIN-1')).toEqual({ feature_type: 'net-new' })
  })
  it('touches only its own shard — a sibling feature is byte-identical after', async () => {
    writeShard('BCIN-OTHER', { feature_type: 'parity-port', legacy_reference: 'keep' })
    const before = readRaw('BCIN-OTHER')
    await updateParityShard(dir, 'BCIN-NEW', { feature_type: 'net-new' })
    expect(readRaw('BCIN-OTHER')).toBe(before)
  })
  it('rejects a patch that would write an invalid enum, leaving bytes unchanged', async () => {
    writeShard('BCIN-1', { feature_type: 'net-new' })
    const before = readRaw('BCIN-1')
    await expect(updateParityShard(dir, 'BCIN-1', { feature_type: 'bogus' })).rejects.toThrow(/PARITY_MAP_/)
    expect(readRaw('BCIN-1')).toBe(before)
  })
  it('refuses to write over a corrupt existing shard (fail closed, bytes preserved)', async () => {
    writeRaw('BCIN-1', '{broken')
    await expect(updateParityShard(dir, 'BCIN-1', { feature_type: 'net-new' })).rejects.toThrow(/PARITY_MAP_/)
    expect(readRaw('BCIN-1')).toBe('{broken')
  })
})

describe('persistFeatureDecision — the only decision writer', () => {
  it('persists the complete two-field answer', async () => {
    const entry = await persistFeatureDecision(dir, 'BCIN-1', {
      feature_type: 'enhancement', legacy_reference: 'Legacy Editor Sorting', capability_applicability: 'required',
    })
    expect(entry).toMatchObject({ feature_type: 'enhancement', legacy_reference: 'Legacy Editor Sorting', capability_applicability: 'required' })
  })
  it('backfills the hash for a same-reference legacy association', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: 'cap-a' })
    const entry = await persistFeatureDecision(dir, 'BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' })
    expect(entry.capability_reference_hash).toBe(hashCapabilityReference('A'))
  })
  it('preserves the association binding to the OLD reference across an A->B correction', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: 'cap-a', capability_reference_hash: hashCapabilityReference('A') })
    const entry = await persistFeatureDecision(dir, 'BCIN-1', { feature_type: 'parity-port', legacy_reference: 'B', capability_applicability: 'required' })
    expect(entry.legacy_reference).toBe('B')
    expect(entry.capability_matrix).toBe('cap-a')
    expect(entry.capability_reference_hash).toBe(hashCapabilityReference('A')) // never relabeled as evidence for B
  })
  it('backfills the OLD hash on an A->B correction of a hashless legacy entry', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: 'cap-a' })
    const entry = await persistFeatureDecision(dir, 'BCIN-1', { feature_type: 'parity-port', legacy_reference: 'B', capability_applicability: 'required' })
    expect(entry.capability_reference_hash).toBe(hashCapabilityReference('A'))
  })
  it('treats case/whitespace-only reference drift as the SAME reference', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A  b', capability_matrix: 'cap-a', capability_reference_hash: hashCapabilityReference('A  b') })
    const entry = await persistFeatureDecision(dir, 'BCIN-1', { feature_type: 'parity-port', legacy_reference: 'a b', capability_applicability: 'required' })
    expect(entry.capability_reference_hash).toBe(hashCapabilityReference('a b'))
  })
})

describe('associateCapabilityArticle — the only association writer', () => {
  it('writes slug + matching hash when the decision is still required and reference-matched', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' })
    const entry = await associateCapabilityArticle(dir, 'BCIN-1', { slug: 'capability-matrix-a-1234abcd', expectedReferenceHash: hashCapabilityReference('A') })
    expect(entry).toMatchObject({ capability_matrix: 'capability-matrix-a-1234abcd', capability_reference_hash: hashCapabilityReference('A') })
  })
  it('throws PARITY_MAP_DECISION_CHANGED when the reference was corrected A->B concurrently', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'B', capability_applicability: 'required' })
    await expect(associateCapabilityArticle(dir, 'BCIN-1', { slug: 'capability-matrix-a-1234abcd', expectedReferenceHash: hashCapabilityReference('A') }))
      .rejects.toThrow(/PARITY_MAP_DECISION_CHANGED/)
    expect(await readParityShard(dir, 'BCIN-1')).not.toHaveProperty('capability_matrix')
  })
  it('throws PARITY_MAP_DECISION_CHANGED when applicability is no longer required', async () => {
    writeShard('BCIN-1', { feature_type: 'net-new', legacy_reference: 'A', capability_applicability: 'not-applicable' })
    await expect(associateCapabilityArticle(dir, 'BCIN-1', { slug: 'capability-matrix-a-1234abcd', expectedReferenceHash: hashCapabilityReference('A') }))
      .rejects.toThrow(/PARITY_MAP_DECISION_CHANGED/)
  })
  it('rejects an unsafe slug without writing', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' })
    await expect(associateCapabilityArticle(dir, 'BCIN-1', { slug: '../../evil', expectedReferenceHash: hashCapabilityReference('A') }))
      .rejects.toThrow(/PARITY_MAP_/)
  })
})

// Task 5 round 2 (Important 1): recording an operator's REJECTION of a
// discovery proposal. Deliberately NOT an association — it binds no article
// and writes no capability_reference_hash, so it does not weaken
// associateCapabilityArticle's "only association writer" invariant. It only
// ever SUPPRESSES a future proposal, whose failure direction is falling
// through to research (safe), never using a wrong article (unsafe).
describe('recordCapabilityDiscoveryRejection — records a declined discovery candidate, binds nothing', () => {
  const slug = 'capability-matrix-advanced-sort'

  it('appends a {slug, reference_hash} row and never writes an association', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' })
    const entry = await recordCapabilityDiscoveryRejection(dir, 'BCIN-1', { slug, referenceHash: hashCapabilityReference('A') })
    expect(entry.capability_discovery_rejections).toEqual([{ slug, reference_hash: hashCapabilityReference('A') }])
    expect(entry).not.toHaveProperty('capability_matrix')
    expect(entry).not.toHaveProperty('capability_reference_hash')
  })

  it('is idempotent — re-rejecting the same slug for the same reference does not duplicate the row', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' })
    await recordCapabilityDiscoveryRejection(dir, 'BCIN-1', { slug, referenceHash: hashCapabilityReference('A') })
    const entry = await recordCapabilityDiscoveryRejection(dir, 'BCIN-1', { slug, referenceHash: hashCapabilityReference('A') })
    expect(entry.capability_discovery_rejections).toHaveLength(1)
  })

  it('accretes rejections for different references and different slugs', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' })
    await recordCapabilityDiscoveryRejection(dir, 'BCIN-1', { slug, referenceHash: hashCapabilityReference('A') })
    await recordCapabilityDiscoveryRejection(dir, 'BCIN-1', { slug, referenceHash: hashCapabilityReference('B') })
    const entry = await recordCapabilityDiscoveryRejection(dir, 'BCIN-1', { slug: 'capability-matrix-other', referenceHash: hashCapabilityReference('A') })
    expect(entry.capability_discovery_rejections).toHaveLength(3)
  })

  it('preserves an existing association and every other field (ADR 0019 additive merge)', async () => {
    writeShard('BCIN-1', {
      feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required',
      capability_matrix: 'capability-matrix-kept', capability_reference_hash: hashCapabilityReference('A'), sources: ['KB1'],
    })
    const entry = await recordCapabilityDiscoveryRejection(dir, 'BCIN-1', { slug, referenceHash: hashCapabilityReference('A') })
    expect(entry.capability_matrix).toBe('capability-matrix-kept')
    expect(entry.sources).toEqual(['KB1'])
  })

  it.each([
    ['an unsafe slug', { slug: '../../evil', referenceHash: hashCapabilityReference('A') }],
    ['a malformed reference hash', { slug: 'capability-matrix-a', referenceHash: 'nope' }],
  ])('rejects %s without writing', async (_label, args) => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_applicability: 'required' })
    await expect(recordCapabilityDiscoveryRejection(dir, 'BCIN-1', args)).rejects.toThrow(/PARITY_MAP_/)
    expect(await readParityShard(dir, 'BCIN-1')).not.toHaveProperty('capability_discovery_rejections')
  })
})

describe('validateEntry — capability_discovery_rejections schema (fails closed on corruption)', () => {
  it.each([
    ['not an array', 'nope'],
    ['a non-object row', ['nope']],
    ['a row with an unsafe slug', [{ slug: '../evil', reference_hash: hashCapabilityReference('A') }]],
    ['a row with a malformed hash', [{ slug: 'capability-matrix-a', reference_hash: 'nope' }]],
    ['a row missing its hash', [{ slug: 'capability-matrix-a' }]],
  ])('refuses to read a shard whose rejections field is %s', async (_label, value) => {
    writeShard('BCIN-1', { feature_type: 'parity-port', capability_discovery_rejections: value })
    await expect(readParityShard(dir, 'BCIN-1')).rejects.toThrow(/PARITY_MAP_INVALID_DISCOVERY_REJECTIONS/)
  })

  it('accepts a well-formed rejections array', async () => {
    writeShard('BCIN-1', {
      feature_type: 'parity-port',
      capability_discovery_rejections: [{ slug: 'capability-matrix-a', reference_hash: hashCapabilityReference('A') }],
    })
    expect((await readParityShard(dir, 'BCIN-1')).capability_discovery_rejections).toHaveLength(1)
  })
})

describe('removeCapabilityAssociationIfUnreferenced — safe shared-slug demotion', () => {
  const slug = 'capability-matrix-shared-1234abcd'
  it('removes only the requested feature binding and reports the remaining users', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A') })
    writeShard('BCIN-2', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A') })
    const r = await removeCapabilityAssociationIfUnreferenced(dir, 'BCIN-1', slug)
    expect(r.remaining).toEqual(['BCIN-2'])
    expect(await readParityShard(dir, 'BCIN-1')).not.toHaveProperty('capability_matrix')
    expect(await readParityShard(dir, 'BCIN-2')).toMatchObject({ capability_matrix: slug })
  })
  it('reports zero remaining users when the last binding goes (article may then be deleted)', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A') })
    expect((await removeCapabilityAssociationIfUnreferenced(dir, 'BCIN-1', slug)).remaining).toEqual([])
  })
  it('removes the complete association group but preserves every other field', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: slug, capability_reference_hash: hashCapabilityReference('A'), sources: ['KB1'] })
    await removeCapabilityAssociationIfUnreferenced(dir, 'BCIN-1', slug)
    const entry = await readParityShard(dir, 'BCIN-1')
    expect(entry).toEqual({ feature_type: 'parity-port', legacy_reference: 'A', sources: ['KB1'] })
  })
  it('refuses a slug mismatch without mutating anything', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: slug })
    const before = readRaw('BCIN-1')
    await expect(removeCapabilityAssociationIfUnreferenced(dir, 'BCIN-1', 'capability-matrix-other-0000aaaa'))
      .rejects.toThrow(/PARITY_MAP_ASSOCIATION_MISMATCH/)
    expect(readRaw('BCIN-1')).toBe(before)
  })
  it('is idempotent — a second demote of an already-unbound feature reports remaining users', async () => {
    writeShard('BCIN-1', { feature_type: 'parity-port', legacy_reference: 'A' })
    writeShard('BCIN-2', { feature_type: 'parity-port', legacy_reference: 'A', capability_matrix: slug })
    const r = await removeCapabilityAssociationIfUnreferenced(dir, 'BCIN-1', slug, { allowMissing: true })
    expect(r.remaining).toEqual(['BCIN-2'])
  })
})

describe('the committed shard dir is never touched by these tests', () => {
  it('resolveParityMapDir({}) is not the temp dir under test', () => {
    expect(resolveParityMapDir({})).not.toBe(dir)
  })
})
