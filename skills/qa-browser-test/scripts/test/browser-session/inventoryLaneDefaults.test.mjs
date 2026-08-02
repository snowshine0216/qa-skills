import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { applyInventoryLaneDefaults } from '../../lib/browser-session/inventoryLaneDefaults.mjs'
import { effectiveInventoryLaneCount } from '../../lib/browser-session/inventoryLaneDefaults.mjs'

const roots = []
const user = (name, capabilities = ['login'], password = undefined) => ({
  name,
  username: name,
  object_type: 'user',
  object_id: `${name}-id`,
  capabilities,
  feature_tags: ['BCIN-8194'],
  source: 'scanned',
  ...(password === undefined ? {} : { password }),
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

  it('threads frozen unit user-capability requirements into production lane selection', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-lane-capabilities-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ execution_units: [
      { unit_id: 'restricted', priority: 'P0', route: 'browser', initial_status: 'pending', required_user_capabilities: ['subscription-full-privilege'] },
      { unit_id: 'ordinary', priority: 'P0', route: 'browser', initial_status: 'pending' },
    ] }))
    await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: user('login-only') })
    await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: user('privileged', ['login', 'subscription-full-privilege']) })
    await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: user('second-login') })
    const result = await applyInventoryLaneDefaults({
      runDir, repoRoot, lanes: 5,
      envInfo: { QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary', QA_LANE_1_PASS: 'p1', QA_LANE_2_PASS: 'p2' },
    })
    expect(result.selection.assignments).toEqual([
      expect.objectContaining({ unit_id: 'restricted', username: 'privileged' }),
      expect.objectContaining({ unit_id: 'ordinary', username: 'login-only' }),
    ])
  })

  it('uses selected inventory credentials at runtime without persisting them', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-lane-inventory-credentials-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ execution_units: [
      { unit_id: 'u1', priority: 'P0', route: 'browser', initial_status: 'pending' },
      { unit_id: 'u2', priority: 'P0', route: 'browser', initial_status: 'pending' },
    ] }))
    await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: user('lane-user-1', ['login'], 'inventory-only-1') })
    const { username: _omitted, ...nameOnlyUser } = user('lane-user-2', ['login'], 'inventory-only-2')
    await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: nameOnlyUser })

    const result = await applyInventoryLaneDefaults({
      runDir, repoRoot, lanes: 5,
      envInfo: { QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary' },
    })

    expect(result.selection).toMatchObject({ mode: 'parallel', effective_lane_count: 2 })
    expect(result.envInfo).toMatchObject({
      QA_LANE_1_USER: 'lane-user-1', QA_LANE_1_PASS: 'inventory-only-1',
      QA_LANE_2_USER: 'lane-user-2', QA_LANE_2_PASS: 'inventory-only-2',
    })
    const persisted = JSON.stringify(JSON.parse(readFileSync(join(runDir, 'context', 'lane_account_selection.json'), 'utf8')))
    expect(persisted).not.toContain('inventory-only-1')
    expect(persisted).not.toContain('inventory-only-2')
    expect(persisted).toContain('inventory-store-runtime')
  })
})
