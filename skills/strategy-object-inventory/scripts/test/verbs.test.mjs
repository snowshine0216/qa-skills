import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb, queryVerb, recordContentVerb } from '../lib/verbs.mjs'

let repoRoot
const AT = '2026-06-22T00:00:00Z'
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-verbs-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const createdObj = (over = {}) => ({
  name: 'DSH_QA-Foo', object_type: 'dashboard', object_id: 'G1', folder_path: 'Shared Reports/BCED-4819',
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
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'DSH_QA-A', folder_path: 'Shared Reports/BCED-4819' }), scannedAt: AT })
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'DSH_QA-B', folder_path: 'Shared Reports/BCED-4819' }), scannedAt: AT })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(2)
    const names = out.map((o) => o.name).sort()
    expect(names).toEqual(['DSH_QA-A', 'DSH_QA-B'])
  })

  it('derives feature_tags from folder_path when the recorded object lacks them (query-by-feature finds it)', async () => {
    // The record write primitive must enforce the invariant for ANY entry path,
    // not only scan / the Stage-5 hook.
    await recordVerb({
      repoRoot, envId: 'e1',
      object: createdObj({ name: 'DSH_No-Tags', folder_path: 'Shared Reports/BCED-4819', feature_tags: [] }),
      scannedAt: AT,
    })
    const byFeature = await queryVerb({ repoRoot, envId: 'e1', filter: { feature: 'BCED-4819' } })
    expect(byFeature).toHaveLength(1)
    expect(byFeature[0].name).toBe('DSH_No-Tags')
    expect(byFeature[0].feature_tags).toContain('BCED-4819')
  })

  it('keeps an explicit non-empty feature_tags list (does not overwrite with folder derivation)', async () => {
    await recordVerb({
      repoRoot, envId: 'e1',
      object: createdObj({ name: 'DSH_Explicit', folder_path: 'Shared Reports/BCED-4819', feature_tags: ['CUSTOM-TAG'] }),
      scannedAt: AT,
    })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out[0].feature_tags).toEqual(['CUSTOM-TAG'])
  })

  it('writes each object type into its dedicated shard file on disk', async () => {
    const routed = [
      ['RPT_R1', 'report', 'report.json'],
      ['DSH_D1', 'dashboard', 'dashboard.json'],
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
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'RPT_Mover', object_type: 'report' }), scannedAt: AT })
    expect(shardNames('e1', 'report.json')).toEqual(['RPT_Mover'])

    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'RPT_Mover', object_type: 'dashboard' }), scannedAt: AT })
    expect(shardNames('e1', 'report.json')).toEqual([])
    expect(shardNames('e1', 'dashboard.json')).toEqual(['RPT_Mover'])

    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(1)
    expect(out[0].object_type).toBe('dashboard')
  })

  it('preserves both writes when two record calls run concurrently', async () => {
    await Promise.all([
      recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'DSH_QA-Con-A' }), scannedAt: AT }),
      recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'DSH_QA-Con-B' }), scannedAt: AT }),
    ])
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out.map((o) => o.name).sort()).toEqual(['DSH_QA-Con-A', 'DSH_QA-Con-B'])
    expect(shardNames('e1', 'dashboard.json').sort()).toEqual(['DSH_QA-Con-A', 'DSH_QA-Con-B'])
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
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'DSH_Fine' }), scannedAt: AT })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe('DSH_Fine')
  })
})

describe('queryVerb', () => {
  it('returns [] for an env with no inventory file', async () => {
    expect(await queryVerb({ repoRoot, envId: 'missing', filter: {} })).toEqual([])
  })
})

describe('recordVerb — naming contract', () => {
  it('refuses a new created report without RPT_ and writes nothing', async () => {
    await expect(recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'Plain', object_type: 'report' }), scannedAt: AT }))
      .rejects.toMatchObject({ code: 'INVENTORY_OBJECT_INVALID' })
    expect(await queryVerb({ repoRoot, envId: 'e1', filter: {} })).toHaveLength(0)
  })

  it('still lets an existing unprefixed row be updated', async () => {
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'Legacy', object_type: 'report', source: 'scanned' }), scannedAt: AT })
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'Legacy', object_type: 'report', capabilities: ['x'] }), scannedAt: AT })
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out[0].capabilities).toEqual(['x'])
  })
})

describe('recordContentVerb', () => {
  const def = { id: 'R1', definition: { grid: { rows: [{ name: 'Category', type: 'attribute' }], columns: [], pageBy: [] } } }

  it('adds the grid to the row with the same object id and keeps its other fields', async () => {
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'RPT_A', object_type: 'report', object_id: 'R1', capabilities: ['keep'] }), scannedAt: AT })
    const res = await recordContentVerb({ repoRoot, envId: 'e1', definition: def, recordedAt: '2026-12-01', scannedAt: AT })
    expect(res).toEqual({ name: 'RPT_A', created: false })
    const [row] = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(row.capabilities).toEqual(['keep'])
    expect(row.grid.rows).toEqual([{ name: 'Category', kind: 'attribute' }])
  })

  it('finds the row by name and folder when the id is not recorded, and fills the id', async () => {
    await recordVerb({ repoRoot, envId: 'e1', object: createdObj({ name: 'RPT_B', object_type: 'report', object_id: null }), scannedAt: AT })
    await recordContentVerb({ repoRoot, envId: 'e1', definition: def, name: 'RPT_B', folder: 'Shared Reports/BCED-4819', recordedAt: 'd', scannedAt: AT })
    const [row] = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(row.object_id).toBe('R1')
    expect(row.grid.rows).toHaveLength(1)
  })

  it('creates a row when a folder and a prefixed name are given', async () => {
    const res = await recordContentVerb({ repoRoot, envId: 'e1', definition: def, name: 'RPT_New', folder: 'Shared Reports/BCFR-6864', recordedAt: 'd', scannedAt: AT })
    expect(res).toEqual({ name: 'RPT_New', created: true })
    const [row] = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(row).toMatchObject({ object_type: 'report', object_id: 'R1', source: 'created', feature_tags: ['BCFR-6864'] })
  })

  it('refuses when no row matches and no folder is given', async () => {
    await expect(recordContentVerb({ repoRoot, envId: 'e1', definition: def, recordedAt: 'd', scannedAt: AT }))
      .rejects.toMatchObject({ code: 'INVENTORY_OBJECT_NOT_FOUND' })
  })
})
