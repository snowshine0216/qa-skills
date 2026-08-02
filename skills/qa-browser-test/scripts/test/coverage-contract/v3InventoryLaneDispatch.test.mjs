import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { prepareV3InventoryLaneDispatch } from '../../lib/coverage-contract/v3InventoryLaneDispatch.mjs'

const roots = []
const inventoryUser = (name) => ({
  name,
  username: name,
  object_type: 'user',
  object_id: `${name}-id`,
  capabilities: ['login', 'subscription-full-privilege'],
  source: 'scanned',
})

afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop(), { recursive: true, force: true })
})

describe('coverage-contract v3 inventory lane dispatch', () => {
  it('selects distinct compatible inventory users and authenticates the parallel batch', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-inventory-lanes-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ execution_units: [
      { unit_id: 'u1', priority: 'P0', route: 'browser', initial_status: 'pending', required_initial_state: ['user-capability:subscription-full-privilege'] },
      { unit_id: 'u2', priority: 'P0', route: 'browser', initial_status: 'pending', required_initial_state: ['user-capability:subscription-full-privilege'] },
    ] }))
    for (const name of ['inventory-user-1', 'inventory-user-2']) {
      await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: inventoryUser(name) })
    }
    const authenticate = vi.fn(async () => ({
      mode: 'parallel',
      lanes: [
        { lane: 1, user: 'inventory-user-1', status: 'authed' },
        { lane: 2, user: 'inventory-user-2', status: 'authed' },
      ],
    }))

    const result = await prepareV3InventoryLaneDispatch({
      runDir,
      repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_PASS: 'runtime-only-2',
      },
      requestedLanes: 5,
      selectedCount: 2,
      authenticate,
    })

    expect(result.laneCount).toBe(2)
    expect(authenticate).toHaveBeenCalledWith(expect.objectContaining({
      runDir,
      lanes: 2,
      onlyLanes: [1, 2],
      envInfo: expect.objectContaining({
        QA_LANE_1_USER: 'inventory-user-1',
        QA_LANE_2_USER: 'inventory-user-2',
      }),
    }))
    const persisted = JSON.parse(readFileSync(join(runDir, 'context', 'lane_account_selection.json'), 'utf8'))
    expect(persisted).toMatchObject({ mode: 'parallel', effective_lane_count: 2 })
  })
})
