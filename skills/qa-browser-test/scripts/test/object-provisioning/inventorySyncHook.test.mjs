import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { maybeRecordToInventory } from '../../lib/object-provisioning/inventorySyncHook.mjs'
import { readInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryRepository.mjs'
import { emptyInventory } from '../../../../strategy-object-inventory/scripts/lib/inventoryStore.mjs'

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
    // Routing-specific: the manifest declares QA-Foo as a dashboard, so it must physically
    // land in the dashboard shard (not report/document/user/others).
    const dashboardShard = JSON.parse(
      readFileSync(join(repoRoot, 'environments', 'tec-l-1183620', 'inventory', 'dashboard.json'), 'utf8'),
    )
    expect(dashboardShard.entries.some((e) => e.object.name === 'QA-Foo')).toBe(true)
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
    const inv = await readInventory(repoRoot, 'tec-l-1183620', emptyInventory({ id: 'tec-l-1183620' }))
    const obj = inv.objects.find((o) => o.name === 'QA-Foo')
    expect(obj).toBeDefined()
    expect(obj.feature_tags).toContain('BCED-4819')
  })
})
