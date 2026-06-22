import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb, queryVerb, syncRunVerb } from '../lib/verbs.mjs'

let repoRoot
const AT = '2026-06-22T00:00:00Z'
beforeEach(() => { repoRoot = mkdtempSync(join(tmpdir(), 'inv-verbs-')) })
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const createdObj = (over = {}) => ({
  name: 'QA-Foo', object_type: 'dashboard', object_id: 'G1', folder_path: 'Shared Reports/BCED-4819',
  owner: 'mstr1', project: 'P', capabilities: [], open_url: null, source: 'created',
  created_by_run: 'run-1', feature_tags: ['BCED-4819'], captured_at: AT, last_seen_at: AT, deep: true, ...over,
})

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
    // not only sync-run / the Stage-5 hook.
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
})

describe('queryVerb', () => {
  it('returns [] for an env with no inventory file', async () => {
    expect(await queryVerb({ repoRoot, envId: 'missing', filter: {} })).toEqual([])
  })
})

describe('syncRunVerb', () => {
  it('backfills created objects from a run dir, joining type/folder from objects_to_create.json', async () => {
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'objects', 'QA-Foo'), { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'QA-Foo', object_type: 'dashboard', target_location: '/Shared Reports/BCED-4819/' }],
      standalone_files: [],
    }))
    writeFileSync(join(runDir, 'objects', 'QA-Foo', 'result.json'), JSON.stringify({
      object_name: 'QA-Foo', status: 'created', location: 'G1',
    }))
    const res = await syncRunVerb({ repoRoot, envId: 'e1', runDir, scannedAt: AT })
    expect(res.added).toBe(1)
    const out = await queryVerb({ repoRoot, envId: 'e1', filter: {} })
    expect(out[0].object_type).toBe('dashboard')
    expect(out[0].folder_path).toBe('/Shared Reports/BCED-4819/')
    expect(out[0].source).toBe('created')
  })

  it('skips non-created results and is idempotent', async () => {
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'objects', 'QA-Bad'), { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
    writeFileSync(join(runDir, 'objects', 'QA-Bad', 'result.json'), JSON.stringify({ object_name: 'QA-Bad', status: 'failed' }))
    const res = await syncRunVerb({ repoRoot, envId: 'e1', runDir, scannedAt: AT })
    expect(res.added).toBe(0)
  })

  it('derives feature_tags from folder_path so query-by-feature finds the synced object', async () => {
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'objects', 'SyncRun Dashboard'), { recursive: true })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'SyncRun Dashboard', object_type: 'dashboard', target_location: 'Shared Reports/BCED-4819' }],
      standalone_files: [],
    }))
    writeFileSync(join(runDir, 'objects', 'SyncRun Dashboard', 'result.json'), JSON.stringify({
      object_name: 'SyncRun Dashboard', status: 'created', location: 'G2',
    }))
    await syncRunVerb({ repoRoot, envId: 'e1', runDir, scannedAt: AT })
    const byFeature = await queryVerb({ repoRoot, envId: 'e1', filter: { feature: 'BCED-4819' } })
    expect(byFeature).toHaveLength(1)
    expect(byFeature[0].name).toBe('SyncRun Dashboard')
    expect(byFeature[0].feature_tags).toContain('BCED-4819')
  })
})
