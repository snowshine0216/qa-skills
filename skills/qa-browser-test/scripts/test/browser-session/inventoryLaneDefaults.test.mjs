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
        QA_LANE_1_USER: 'lane-user-1', QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_USER: 'lane-user-2', QA_LANE_2_PASS: 'runtime-only-2',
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

  it('preserves an active sparse-lane account reservation while selecting a replacement', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-lane-reservation-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: user('active-user', ['login', 'active-only', 'replacement-only']),
    })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: user('replacement-user', ['login', 'replacement-only']),
    })

    const result = await applyInventoryLaneDefaults({
      runDir, repoRoot, lanes: 2,
      envInfo: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_PASS: 'p1', QA_LANE_2_PASS: 'p2',
      },
      runnableUnits: [
        { id: 'replacement', required_user_capabilities: ['replacement-only'] },
        { id: 'active', required_user_capabilities: ['active-only'] },
      ],
      reservations: [{ lane: 2, unit_id: 'active', username: 'active-user' }],
    })

    expect(result.envInfo).toMatchObject({
      QA_LANE_1_USER: 'replacement-user', QA_LANE_2_USER: 'active-user',
    })
    expect(result.selection.assignments).toEqual([
      expect.objectContaining({ lane: 1, unit_id: 'replacement', username: 'replacement-user' }),
      expect.objectContaining({ lane: 2, unit_id: 'active', username: 'active-user' }),
    ])
  })

  it('pairs a newly selected username with its matching runtime password instead of the old lane password', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-lane-credential-pair-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: user('u2', ['login', 'active-only']),
    })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: user('u3', ['login', 'replacement-only']),
    })

    const result = await applyInventoryLaneDefaults({
      runDir, repoRoot, lanes: 2,
      envInfo: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'u1', QA_LANE_1_PASS: 'old-u1-password',
        QA_LANE_2_USER: 'u2', QA_LANE_2_PASS: 'u2-password',
        QA_LIBRARY_USER3_PASS: 'selected-u3-password',
        envs: { library: { users: { user3: { user: 'u3', pass_env: 'QA_LIBRARY_USER3_PASS' } } } },
      },
      runnableUnits: [
        { id: 'replacement', required_user_capabilities: ['replacement-only'] },
        { id: 'active', required_user_capabilities: ['active-only'] },
      ],
      reservations: [{ lane: 2, unit_id: 'active', username: 'u2' }],
    })

    expect(result.envInfo).toMatchObject({
      QA_LANE_1_USER: 'u3', QA_LANE_1_PASS: 'selected-u3-password',
      QA_LANE_2_USER: 'u2', QA_LANE_2_PASS: 'u2-password',
    })
    expect(JSON.stringify(result.selection)).not.toContain('selected-u3-password')
  })

  it('removes the old lane password when the selected username has no matching credential', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-lane-missing-credential-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: user('u2', ['login', 'active-only']),
    })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
      object: user('u3', ['login', 'replacement-only']),
    })

    const result = await applyInventoryLaneDefaults({
      runDir, repoRoot, lanes: 2,
      envInfo: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'u1', QA_LANE_1_PASS: 'old-u1-password',
        QA_LANE_2_USER: 'u2', QA_LANE_2_PASS: 'u2-password',
      },
      runnableUnits: [
        { id: 'replacement', required_user_capabilities: ['replacement-only'] },
        { id: 'active', required_user_capabilities: ['active-only'] },
      ],
      reservations: [{ lane: 2, unit_id: 'active', username: 'u2' }],
    })

    expect(result.envInfo.QA_LANE_1_USER).toBe('u3')
    expect(result.envInfo).not.toHaveProperty('QA_LANE_1_PASS')
    expect(result.selection).toMatchObject({
      mode: 'serial-fallback',
      fallback_reason: 'inventory users selected but credential source is missing for lanes 1',
    })
    expect(JSON.stringify(result.selection)).not.toContain('old-u1-password')
  })
})
