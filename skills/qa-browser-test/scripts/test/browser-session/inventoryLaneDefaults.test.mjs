import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { applyInventoryLaneDefaults } from '../../lib/browser-session/inventoryLaneDefaults.mjs'
import { effectiveInventoryLaneCount } from '../../lib/browser-session/inventoryLaneDefaults.mjs'

const roots = []
const user = (name) => ({
  name,
  username: name,
  object_type: 'user',
  object_id: `${name}-id`,
  capabilities: ['login'],
  feature_tags: ['BCIN-8194'],
  source: 'scanned',
})

afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop(), { recursive: true, force: true })
})

describe('inventory lane defaults', () => {
  it('uses the inventory-selected effective count instead of requiring all five ceiling lanes', () => {
    expect(effectiveInventoryLaneCount(5, { effective_lane_count: 2 })).toBe(2)
    expect(effectiveInventoryLaneCount(5, null)).toBe(5)
  })

  it('resolves inventory from raw QA_* env used by the standalone auth verb', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-lane-defaults-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      execution_units: [
        { unit_id: 'u1', priority: 'P0', route: 'browser', initial_status: 'pending' },
        { unit_id: 'u2', priority: 'P0', route: 'browser', initial_status: 'pending' },
      ],
    }))
    for (const name of ['lane-user-1', 'lane-user-2']) {
      await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: user(name) })
    }

    const result = await applyInventoryLaneDefaults({
      runDir,
      repoRoot,
      lanes: 5,
      envInfo: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_PASS: 'runtime-only-2',
      },
    })

    expect(result.selection).toMatchObject({ mode: 'parallel', effective_lane_count: 2 })
    expect(result.envInfo).toMatchObject({
      QA_LANE_1_USER: 'lane-user-1',
      QA_LANE_2_USER: 'lane-user-2',
    })
  })
})
