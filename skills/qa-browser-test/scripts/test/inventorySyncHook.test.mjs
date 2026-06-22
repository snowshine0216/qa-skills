import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { maybeRecordToInventory } from '../lib/inventorySyncHook.mjs'

let repoRoot, runDir
beforeEach(() => {
  repoRoot = mkdtempSync(join(tmpdir(), 'inv-hook-'))
  runDir = join(repoRoot, 'run')
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    strategy_objects: [{ name: 'QA-Foo', object_type: 'dashboard', target_location: '/Shared Reports/BCED-4819/' }],
    standalone_files: [],
  }))
})
afterEach(() => { rmSync(repoRoot, { recursive: true, force: true }) })

const env = (over = {}) => ({ QA_BI_DEFAULT_URL: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategy', ...over })

describe('maybeRecordToInventory', () => {
  it('records a created object and writes the env inventory', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'created', location: 'G1' },
      repoRoot, env: env(),
    })
    expect(res.recorded).toBe(true)
    expect(existsSync(join(repoRoot, 'environments', 'tec-l-1183620', 'inventory.json'))).toBe(true)
  })

  it('is a no-op when QA_OBJECT_INVENTORY_SYNC=0', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'created' },
      repoRoot, env: env({ QA_OBJECT_INVENTORY_SYNC: '0' }),
    })
    expect(res.recorded).toBe(false)
    expect(res.reason).toBe('disabled')
  })

  it('is a no-op for non-created status', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'partial' }, repoRoot, env: env(),
    })
    expect(res.recorded).toBe(false)
  })

  it('never throws — swallows errors into reason', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'created' },
      repoRoot, env: env({ QA_BI_DEFAULT_URL: '' , QA_LIBRARY_DEFAULT_URL: '' }),
    })
    expect(res.recorded).toBe(false)
    expect(res.reason).toBe('no-env-url')
  })

  it('derives feature_tags from folder_path so the recorded object is queryable by feature', async () => {
    const res = await maybeRecordToInventory({
      runDir, unitId: 'QA-Foo', result: { object_name: 'QA-Foo', status: 'created', location: 'G1' },
      repoRoot, env: env(),
    })
    expect(res.recorded).toBe(true)
    const { readFileSync } = await import('node:fs')
    const inv = JSON.parse(readFileSync(join(repoRoot, 'environments', 'tec-l-1183620', 'inventory.json'), 'utf8'))
    const obj = inv.objects.find((o) => o.name === 'QA-Foo')
    expect(obj).toBeDefined()
    expect(obj.feature_tags).toContain('BCED-4819')
  })
})
