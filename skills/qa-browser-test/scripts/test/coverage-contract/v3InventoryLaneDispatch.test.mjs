import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { prepareV3InventoryLaneDispatch } from '../../lib/coverage-contract/v3InventoryLaneDispatch.mjs'

const roots = []
const inventoryUser = (name, capabilities = ['login', 'subscription-full-privilege']) => ({
  name,
  username: name,
  object_type: 'user',
  object_id: `${name}-id`,
  capabilities,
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
        QA_LANE_1_USER: 'inventory-user-1', QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_USER: 'inventory-user-2', QA_LANE_2_PASS: 'runtime-only-2',
      },
      requestedLanes: 5,
      selectedUnits: [
        { id: 'u1', required_initial_state: ['user-capability:subscription-full-privilege'] },
        { id: 'u2', required_initial_state: ['user-capability:subscription-full-privilege'] },
      ],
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

  it('selects users for the actual dispatch batch and persists auth fallback truthfully', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-selected-lanes-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    for (const entry of [
      { ...inventoryUser('ordinary'), capabilities: ['login'] },
      inventoryUser('privileged-1'),
      inventoryUser('privileged-2'),
    ]) await recordVerb({ repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z', object: entry })

    const result = await prepareV3InventoryLaneDispatch({
      runDir, repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'privileged-1', QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_USER: 'privileged-2', QA_LANE_2_PASS: 'runtime-only-2',
      },
      requestedLanes: 5,
      selectedUnits: [
        { id: 'selected-1', required_user_capabilities: ['subscription-full-privilege'] },
        { id: 'selected-2', required_user_capabilities: ['subscription-full-privilege'] },
      ],
      authenticate: vi.fn(async () => ({ mode: 'serial-fallback', reason: 'fixture auth failed', lanes: [] })),
    })

    expect(result.laneCount).toBe(1)
    const persisted = JSON.parse(readFileSync(join(runDir, 'context', 'lane_account_selection.json'), 'utf8'))
    expect(persisted).toMatchObject({
      mode: 'serial-fallback', effective_lane_count: 1, fallback_reason: 'fixture auth failed',
    })
    expect(persisted.assignments).toEqual([
      expect.objectContaining({ unit_id: 'selected-1', username: 'privileged-1' }),
    ])
  })

  it('refuses a staggered wN launch when inventory cannot authenticate that free lane', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-staggered-auth-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    await recordVerb({
      repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z',
      object: inventoryUser('only-compatible-user'),
    })
    const authenticate = vi.fn(async () => ({ mode: 'parallel', lanes: [] }))

    await expect(prepareV3InventoryLaneDispatch({
      runDir, repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_PASS: 'runtime-only-1',
      },
      requestedLanes: 2,
      selectedUnits: [
        { id: 'active', required_user_capabilities: ['subscription-full-privilege'] },
        { id: 'replacement', required_user_capabilities: ['subscription-full-privilege'] },
      ],
      onlyLanes: [2],
      authenticate,
    })).rejects.toThrow(/unavailable authenticated lane/)
    expect(authenticate).not.toHaveBeenCalled()
  })

  it('rejects a free lane whose inventory assignment belongs to an active unit', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-exact-lane-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    for (const name of ['active-user-1', 'active-user-2']) {
      await recordVerb({
        repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-02T00:00:00Z',
        object: inventoryUser(name, ['login', 'active-only']),
      })
    }
    const authenticate = vi.fn(async () => ({
      mode: 'parallel', lanes: [{ lane: 1, user: 'active-user-1', status: 'authed' }],
    }))

    await expect(prepareV3InventoryLaneDispatch({
      runDir, repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'replacement-user', QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_USER: 'active-user', QA_LANE_2_PASS: 'runtime-only-2',
      },
      requestedLanes: 3,
      selectedUnits: [
        { id: 'replacement', required_user_capabilities: ['replacement-only'] },
        { id: 'active-2', required_user_capabilities: ['active-only'] },
        { id: 'active-3', required_user_capabilities: ['active-only'] },
      ],
      onlyLanes: [1],
      authenticate,
    })).rejects.toThrow(/unavailable authenticated lane/)
    expect(authenticate).not.toHaveBeenCalled()
  })

  it('rejects when authentication omits the exact selected sparse lane', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-missing-auth-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const authenticate = vi.fn(async () => ({ mode: 'parallel', lanes: [] }))

    await expect(prepareV3InventoryLaneDispatch({
      runDir, repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://no-inventory.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'lane-1', QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_USER: 'lane-2', QA_LANE_2_PASS: 'runtime-only-2',
      },
      requestedLanes: 2,
      selectedUnits: [{ id: 'replacement' }, { id: 'active' }],
      onlyLanes: [1],
      authenticate,
    })).rejects.toThrow(/refusing parallel dispatch/)
    expect(authenticate).toHaveBeenCalledOnce()
  })

  it('threads an active w2 account reservation into sparse w1 authentication', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-account-reservation-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    for (const entry of [
      inventoryUser('active-user', ['login', 'active-only', 'replacement-only']),
      inventoryUser('replacement-user', ['login', 'replacement-only']),
    ]) {
      await recordVerb({
        repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z', object: entry,
      })
    }
    const authenticate = vi.fn(async ({ envInfo }) => ({
      mode: 'parallel',
      lanes: [{ lane: 1, user: envInfo.QA_LANE_1_USER, status: 'authed' }],
    }))

    const result = await prepareV3InventoryLaneDispatch({
      runDir, repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'replacement-user', QA_LANE_1_PASS: 'runtime-only-1',
        QA_LANE_2_USER: 'active-user', QA_LANE_2_PASS: 'runtime-only-2',
      },
      requestedLanes: 2,
      selectedUnits: [
        { id: 'replacement', required_user_capabilities: ['replacement-only'] },
        { id: 'active', required_user_capabilities: ['active-only'] },
      ],
      reservations: [{ lane: 2, unit_id: 'active', username: 'active-user' }],
      onlyLanes: [1],
      authenticate,
    })

    expect(authenticate).toHaveBeenCalledWith(expect.objectContaining({
      reservations: [{ lane: 2, unit_id: 'active', username: 'active-user' }],
      envInfo: expect.objectContaining({
        QA_LANE_1_USER: 'replacement-user', QA_LANE_2_USER: 'active-user',
      }),
    }))
    expect(result.authentication.lanes).toEqual([
      expect.objectContaining({ lane: 1, user: 'replacement-user', status: 'authed' }),
    ])
  })

  it('keeps the lane-5 reservation bound while authenticating free w1', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-lane-five-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    for (const name of ['replacement-user', 'active-user']) {
      await recordVerb({
        repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
        object: inventoryUser(name, ['login']),
      })
    }
    const authenticate = vi.fn(async ({ envInfo }) => ({
      mode: 'parallel',
      lanes: [{ lane: 1, user: envInfo.QA_LANE_1_USER, status: 'authed' }],
    }))

    const result = await prepareV3InventoryLaneDispatch({
      runDir, repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'replacement-user', QA_LANE_1_PASS: 'replacement-password',
        QA_LANE_5_USER: 'active-user', QA_LANE_5_PASS: 'active-password',
      },
      requestedLanes: 5,
      selectedUnits: [{ id: 'replacement' }, null, null, null, { id: 'active' }],
      reservations: [{ lane: 5, unit_id: 'active', username: 'active-user' }],
      onlyLanes: [1],
      authenticate,
    })

    expect(authenticate).toHaveBeenCalledWith(expect.objectContaining({
      lanes: 5,
      onlyLanes: [1],
      reservations: [{ lane: 5, unit_id: 'active', username: 'active-user' }],
      envInfo: expect.objectContaining({
        QA_LANE_1_USER: 'replacement-user', QA_LANE_5_USER: 'active-user',
      }),
    }))
    expect(result).toMatchObject({ laneCount: 1 })
  })

  it('rejects a selected user without a matching password source before authentication I/O', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'qbt-v3-credential-source-'))
    roots.push(repoRoot)
    const runDir = join(repoRoot, 'run')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    for (const name of ['u2', 'u3']) {
      await recordVerb({
        repoRoot, envId: 'tec-l-9', scannedAt: '2026-08-25T00:00:00Z',
        object: inventoryUser(name, ['login']),
      })
    }
    const authenticate = vi.fn()

    await expect(prepareV3InventoryLaneDispatch({
      runDir, repoRoot,
      envInfo: { envs: { library: { users: {} } } },
      runtimeConfig: {
        QA_APP_URL: 'https://tec-l-9.example/MicroStrategyLibrary',
        QA_LANE_1_USER: 'u1', QA_LANE_1_PASS: 'old-u1-password',
        QA_LANE_2_USER: 'u2', QA_LANE_2_PASS: 'u2-password',
      },
      requestedLanes: 2,
      selectedUnits: [{ id: 'replacement' }, { id: 'active' }],
      reservations: [{ lane: 2, unit_id: 'active', username: 'u2' }],
      onlyLanes: [1],
      authenticate,
    })).rejects.toThrow(/refusing staggered shared-session fallback/i)
    expect(authenticate).not.toHaveBeenCalled()
    expect(readFileSync(join(runDir, 'context', 'lane_account_selection.json'), 'utf8'))
      .not.toContain('old-u1-password')
  })
})
