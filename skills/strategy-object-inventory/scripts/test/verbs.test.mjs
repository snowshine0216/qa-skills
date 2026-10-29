import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb, queryVerb } from '../lib/verbs.mjs'

let repoRoot
const AT = '2026-06-22T00:00:00Z'
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-verbs-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const createdObj = (over = {}) => ({
  name: 'QA-Foo', object_type: 'dashboard', object_id: 'G1', folder_path: 'Shared Reports/BCED-4819',
  owner: 'mstr1', project: 'P', capabilities: [], open_url: null, source: 'created',
  created_by_run: 'run-1', feature_tags: ['BCED-4819'], captured_at: AT, last_seen_at: AT, deep: true, ...over,
})

const readShard = (envId, file) =>
  JSON.parse(readFileSync(join(repoRoot, 'environments', envId, 'inventory', file), 'utf8'))

const shardNames = (envId, file) => readShard(envId, file).entries.map((entry) => entry.object.name)

describe('recordVerb', () => {
  it('appends a created object and is idempotent', async () => {
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj(), scannedAt: AT })
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj(), scannedAt: AT })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(1)
    expect(out[0].source).toBe('created')
  })

  it('two sequential record calls for distinct objects both persist (no lost update)', async () => {
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'QA-A', folder_path: 'Shared Reports/BCED-4819' }), scannedAt: AT })
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'QA-B', folder_path: 'Shared Reports/BCED-4819' }), scannedAt: AT })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(2)
    const names = out.map((o) => o.name).sort()
    expect(names).toEqual(['QA-A', 'QA-B'])
  })

  it('derives feature_tags from folder_path when the recorded object lacks them (query-by-feature finds it)', async () => {
    // The record write primitive must enforce the invariant for ANY entry path,
    // not only scan / the Stage-5 hook.
    await recordVerb({
      repoRoot, envId: 'e1',
      object: createdObj({ name: 'No-Tags', folder_path: 'Shared Reports/BCED-4819', feature_tags: [] }),
      scannedAt: AT,
    })
    const byFeature = await queryVerb({ repoRoot, envId: 'e1', filter: { feature: 'BCED-4819' } })
    expect(byFeature).toHaveLength(1)
    expect(byFeature[0].name).toBe('No-Tags')
    expect(byFeature[0].feature_tags).toContain('BCED-4819')
  })

  it('keeps an explicit non-empty feature_tags list (does not overwrite with folder derivation)', async () => {
    await recordVerb({
      repoRoot, envId: 'e1',
      object: createdObj({ name: 'Explicit', folder_path: 'Shared Reports/BCED-4819', feature_tags: ['CUSTOM-TAG'] }),
      scannedAt: AT,
    })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out[0].feature_tags).toEqual(['CUSTOM-TAG'])
  })

  it('writes each object type into its dedicated shard file on disk', async () => {
    const routed = [
      ['R1', 'report', 'report.json'],
      ['D1', 'dashboard', 'dashboard.json'],
      ['C1', 'document', 'document.json'],
      ['U1', 'user', 'user.json'],
      ['P1', 'prompt', 'others.json'],
    ]
    for (const [name, objectType] of routed) {
      await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name, object_type: objectType }), scannedAt: AT })
    }
    for (const [name, , file] of routed) expect(shardNames('e1', file)).toEqual([name])
    expect(await queryVerb({ repoRoot, envId: 'e1', filter: {} })).toHaveLength(routed.length)
  })

  it('moves an object between shards when a re-record changes its object_type', async () => {
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'Mover', object_type: 'report' }), scannedAt: AT })
    expect(shardNames('e1', 'report.json')).toEqual(['Mover'])

    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'Mover', object_type: 'dashboard' }), scannedAt: AT })
    expect(shardNames('e1', 'report.json')).toEqual([])
    expect(shardNames('e1', 'dashboard.json')).toEqual(['Mover'])

    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(1)
    expect(out[0].object_type).toBe('dashboard')
  })

  it('preserves both writes when two record calls run concurrently', async () => {
    await Promise.all([
      recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'QA-Con-A' }), scannedAt: AT }),
      recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'QA-Con-B' }), scannedAt: AT }),
    ])
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out.map((o) => o.name).sort()).toEqual(['QA-Con-A', 'QA-Con-B'])
    expect(shardNames('e1', 'dashboard.json').sort()).toEqual(['QA-Con-A', 'QA-Con-B'])
  })
})

// The escape-hatch `rebuild` verb permanently refuses an entry whose object lacks a usable
// string `name` (inventoryRebuildInputs.mjs). recordVerb must refuse the same objects at write
// time, with a stable code, so a sanctioned verb can never push the store into a state only
// rebuild's failure would reveal.
describe('recordVerb — object validation', () => {
  it('rejects an object with no name, leaving the store unchanged', async () => {
    const { name, ...noName } = createdObj()
    await expect(recordVerb({ repoRoot, envId: 'e1', object: noName, scannedAt: AT }))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_OBJECT_INVALID' }))
    expect(await queryVerb({ repoRoot, envId: 'e1', filter: {} })).toEqual([])
  })

  it('rejects an object whose name is not a string, leaving the store unchanged', async () => {
    await expect(recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 42 }), scannedAt: AT }))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_OBJECT_INVALID' }))
    expect(await queryVerb({ repoRoot, envId: 'e1', filter: {} })).toEqual([])
  })

  it('rejects an object with an empty-string name, leaving the store unchanged', async () => {
    await expect(recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: '' }), scannedAt: AT }))
      .rejects.toThrow(expect.objectContaining({ code: 'INVENTORY_OBJECT_INVALID' }))
    expect(await queryVerb({ repoRoot, envId: 'e1', filter: {} })).toEqual([])
  })

  it('still records a normal object, including after a prior rejection', async () => {
    await expect(recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: '' }), scannedAt: AT })).rejects.toThrow()
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'Fine' }), scannedAt: AT })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe('Fine')
  })
})

describe('queryVerb', () => {
  it('returns [] for an env with no inventory file', async () => {
    expect(await queryVerb({ repoRoot, envId: 'missing', filter: {} })).toEqual([])
  })
})
