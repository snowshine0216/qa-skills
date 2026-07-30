import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  COLLAPSE_SHARD_SCHEMA_VERSION,
  persistCollapseDecisions,
  readAllCollapseShards,
  readCollapseShard,
  resolveCollapseMapDir,
  shardPathFor,
} from '../../lib/spine/collapseMapStore.mjs'

const dirs = []
const sandbox = () => { const d = mkdtempSync(join(tmpdir(), 'collapse-map-')); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

const accept = (extra = {}) => ({
  verdict: 'accept', rationale: 'r', evidence_refs: ['CT10'],
  decided_by: 'bill', decided_at: '2026-07-30T00:00:00.000Z', ...extra,
})

describe('resolveCollapseMapDir', () => {
  it('honours the injection point, so tests never touch the repo shard dir', () => {
    expect(resolveCollapseMapDir({ FQPO_COLLAPSE_MAP_DIR: '/tmp/x' })).toBe('/tmp/x')
  })

  it('defaults under the skill root', () => {
    expect(resolveCollapseMapDir({})).toMatch(/references[/\\]collapse-map$/)
  })
})

describe('shardPathFor — the key becomes a filename', () => {
  it('rejects traversal, spaces and empties before any path join', () => {
    for (const bad of ['../escape', 'a/b', '', '  ', 'has space', null, 42]) {
      expect(() => shardPathFor('/tmp', bad)).toThrow(/COLLAPSE_MAP_INVALID_FEATURE_KEY/)
    }
  })

  it('accepts a normal issue key', () => {
    expect(shardPathFor('/tmp', 'BCIN-8194')).toBe('/tmp/BCIN-8194.json')
  })
})

describe('readCollapseShard', () => {
  it('returns {} for an unmapped feature — the expected first-run case', async () => {
    expect(await readCollapseShard(sandbox(), 'BCIN-1')).toEqual({})
  })

  it('round-trips a persisted decision', async () => {
    const dir = sandbox()
    await persistCollapseDecisions(dir, 'BCIN-1', { 'd:cls': accept() })
    expect(await readCollapseShard(dir, 'BCIN-1')).toEqual({ 'd:cls': accept() })
  })

  it.each([
    ['not valid JSON', '{oops', /COLLAPSE_MAP_SHARD_MALFORMED/],
    ['a JSON array', '[]', /COLLAPSE_MAP_SHARD_MALFORMED/],
    ['a wrong schema version', JSON.stringify({ schema_version: 99, feature_key: 'BCIN-1', decisions: {} }), /COLLAPSE_MAP_SHARD_SCHEMA_VERSION/],
    ['a mismatched feature key', JSON.stringify({ schema_version: 1, feature_key: 'OTHER', decisions: {} }), /COLLAPSE_MAP_SHARD_KEY_MISMATCH/],
    ['a malformed decision key', JSON.stringify({ schema_version: 1, feature_key: 'BCIN-1', decisions: { nocolon: { verdict: 'accept', decided_by: 'b', decided_at: 't' } } }), /COLLAPSE_MAP_INVALID_KEY/],
    ['an unknown verdict', JSON.stringify({ schema_version: 1, feature_key: 'BCIN-1', decisions: { 'd:c': { verdict: 'maybe', decided_by: 'b', decided_at: 't' } } }), /COLLAPSE_MAP_INVALID_VERDICT/],
    ['an unsigned accept', JSON.stringify({ schema_version: 1, feature_key: 'BCIN-1', decisions: { 'd:c': { verdict: 'accept' } } }), /COLLAPSE_MAP_INCOMPLETE_DECISION/],
  ])('fails closed on %s', async (_label, body, pattern) => {
    // Every one of these must throw rather than degrade. Degrading to "unasked"
    // re-asks forever; degrading to "accepted" deletes coverage silently.
    const dir = sandbox()
    writeFileSync(join(dir, 'BCIN-1.json'), body)
    await expect(readCollapseShard(dir, 'BCIN-1')).rejects.toThrow(pattern)
  })

  it('leaves a corrupt shard byte-identical on disk', async () => {
    const dir = sandbox()
    const path = join(dir, 'BCIN-1.json')
    writeFileSync(path, '{oops')
    await expect(readCollapseShard(dir, 'BCIN-1')).rejects.toThrow()
    expect(readFileSync(path, 'utf8')).toBe('{oops')
  })
})

describe('persistCollapseDecisions', () => {
  it('merges into existing answers rather than replacing them', async () => {
    const dir = sandbox()
    await persistCollapseDecisions(dir, 'BCIN-1', { 'a:cls': accept() })
    const all = await persistCollapseDecisions(dir, 'BCIN-1', { 'b:cls': accept({ verdict: 'reject' }) })
    expect(Object.keys(all).sort()).toEqual(['a:cls', 'b:cls'])
  })

  it('writes the declared schema version and feature key', async () => {
    const dir = sandbox()
    await persistCollapseDecisions(dir, 'BCIN-1', { 'a:cls': accept() })
    const doc = JSON.parse(readFileSync(join(dir, 'BCIN-1.json'), 'utf8'))
    expect(doc).toMatchObject({ schema_version: COLLAPSE_SHARD_SCHEMA_VERSION, feature_key: 'BCIN-1' })
  })

  it('validates BEFORE writing, leaving prior answers untouched on rejection', async () => {
    const dir = sandbox()
    await persistCollapseDecisions(dir, 'BCIN-1', { 'a:cls': accept() })
    const before = readFileSync(join(dir, 'BCIN-1.json'), 'utf8')
    await expect(persistCollapseDecisions(dir, 'BCIN-1', { 'b:cls': { verdict: 'accept' } }))
      .rejects.toThrow(/COLLAPSE_MAP_INCOMPLETE_DECISION/)
    expect(readFileSync(join(dir, 'BCIN-1.json'), 'utf8')).toBe(before)
  })

  it('refuses to write into a corrupt shard', async () => {
    const dir = sandbox()
    writeFileSync(join(dir, 'BCIN-1.json'), '{oops')
    await expect(persistCollapseDecisions(dir, 'BCIN-1', { 'a:cls': accept() })).rejects.toThrow(/MALFORMED/)
  })
})

describe('readAllCollapseShards', () => {
  it('is empty for a directory that does not exist yet', async () => {
    expect(await readAllCollapseShards(join(sandbox(), 'nope'))).toEqual({ features: {} })
  })

  it('lists every mapped feature', async () => {
    const dir = sandbox()
    mkdirSync(dir, { recursive: true })
    await persistCollapseDecisions(dir, 'BCIN-1', { 'a:cls': accept() })
    await persistCollapseDecisions(dir, 'BCIN-2', { 'a:cls': accept() })
    expect(Object.keys((await readAllCollapseShards(dir)).features).sort()).toEqual(['BCIN-1', 'BCIN-2'])
  })
})

// parseConfirmDeclarations / readConfirmDeclarations have their own dedicated
// suite at collapseConfirmations.test.mjs, mirroring collapseConfirmations.mjs.
