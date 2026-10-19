import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureLanesAuthed } from '../../lib/browser-session/ensureLanesAuthed.mjs'
import { applyInventoryLaneDefaults } from '../../lib/browser-session/inventoryLaneDefaults.mjs'
import { prepareV3InventoryLaneDispatch } from '../../lib/coverage-contract/v3InventoryLaneDispatch.mjs'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { performDispatchEffect } from '../../lib/batch/dispatchBatch.mjs'
import { prepareDispatchManifest } from '../../lib/scenario-execution/executionDispatchManifest.mjs'

const POLICY = 'required-five-ai-admin-v1'
const APP = 'https://required-lanes.example/MicroStrategyLibrary'
const config = (overrides = {}) => ({
  library_execution_policy: POLICY, QA_APP_URL: APP,
  QA_LIBRARY_DEFAULT_USER: 'creator', QA_LIBRARY_DEFAULT_PASS: 'synthetic-default',
  ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [
    [`QA_LANE_${i + 1}_USER`, `ai-admin-${i + 1}`],
    [`QA_LANE_${i + 1}_PASS`, 'synthetic-lane-canary'],
  ]).flat()), ...overrides,
})
const roots = []
const temp = () => { const root = mkdtempSync(join(tmpdir(), 'rl-')); roots.push(root); return root }
afterEach(() => roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true })))
const successfulAuth = (env) => ({ mode: 'parallel', lanes: Array.from({ length: 5 }, (_, i) => ({
  lane: i + 1, user: env[`QA_LANE_${i + 1}_USER`], status: 'authed',
})) })
const fakeCli = vi.fn(async (args) => ({ code: 0, stderr: '', stdout: args.includes('eval')
  ? String(args.at(-1)).includes('querySelector') ? 'true' : JSON.stringify(`${APP}/#/home`)
  : '' }))

describe('required named Library lane policy', () => {
  it('does not replace required accounts with inventory defaults', async () => {
    const envInfo = config()
    const repoRoot = temp()
    for (const username of ['inventory-one', 'inventory-two']) {
      await recordVerb({ repoRoot, envId: 'required-lanes', scannedAt: '2026-10-19T00:00:00Z',
        object: { name: username, username, object_type: 'user', object_id: username,
          capabilities: ['login'], password: 'synthetic-inventory-canary' } })
    }
    const result = await applyInventoryLaneDefaults({ runDir: temp(), repoRoot, envInfo, lanes: 5,
      runnableUnits: [{ id: 'one' }, { id: 'two' }] })
    expect(result.envInfo).toEqual(envInfo)
    expect(result.selection).toBeNull()
  })

  it('blocks unavailable assigned-account capability evidence instead of selecting another account', async () => {
    await expect(applyInventoryLaneDefaults({ runDir: temp(), repoRoot: temp(), envInfo: config(), lanes: 5,
      runnableUnits: [{ id: 'scenario-01', required_user_capabilities: ['subscription-full-privilege'] }] }))
      .rejects.toThrow(/SETUP_BLOCKED.*CAPABILITIES/)
  })

  it('authenticates all five even when a dispatch only needs lane 1; persists no password', async () => {
    const runDir = temp()
    const result = await ensureLanesAuthed({ runDir, envInfo: config(), lanes: 5, onlyLanes: [1], runCli: fakeCli })
    expect(result.lanes.map((lane) => lane.user)).toEqual(Array.from({ length: 5 }, (_, i) => `ai-admin-${i + 1}`))
    expect(result.lanes.every((lane) => lane.status === 'authed')).toBe(true)
    expect(readFileSync(join(runDir, 'lane_auth.json'), 'utf8')).not.toContain('synthetic-lane-canary')
  })

  it('uses the recorded Library endpoint and runtime-only password references', async () => {
    const runDir = temp()
    const envInfo = config({ QA_APP_URL: undefined, QA_LIBRARY_DEFAULT_URL: APP,
      envs: { library: { urls: { default: APP }, users: {} } } })
    await expect(ensureLanesAuthed({ runDir, envInfo, lanes: 5, runCli: fakeCli })).resolves.toMatchObject({ mode: 'parallel' })
  })

  it('blocks missing credentials and invisible per-user fixtures before any browser call', async () => {
    const runDir = temp()
    const runCli = vi.fn()
    await expect(ensureLanesAuthed({ runDir, envInfo: config({ QA_LANE_5_PASS: '' }), lanes: 5, runCli }))
      .rejects.toThrow(/SETUP_BLOCKED/)
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ id: 's1', name: 'Subscription', object_type: 'subscription' }],
    }))
    await expect(ensureLanesAuthed({ runDir, envInfo: config(), lanes: 5, runCli }))
      .rejects.toThrow(/SETUP_BLOCKED.*FIXTURES/)
    expect(runCli).not.toHaveBeenCalled()
  })

  it('requires all five authenticated identities for a one-unit v3 dispatch', async () => {
    const env = config()
    const authenticate = vi.fn(async () => successfulAuth(env))
    const result = await prepareV3InventoryLaneDispatch({ runDir: temp(), repoRoot: temp(), envInfo: env,
      runtimeConfig: {}, requestedLanes: 5, selectedUnits: [{ id: 'only-unit' }], authenticate })
    expect(authenticate).toHaveBeenCalledWith(expect.objectContaining({ lanes: 5 }))
    expect(result.laneCount).toBe(1)
    for (const authentication of [ { mode: 'serial-fallback', lanes: [] },
      { mode: 'parallel', lanes: successfulAuth(env).lanes.slice(0, 4) },
      { mode: 'parallel', lanes: successfulAuth(env).lanes.map((lane) => ({ ...lane, user: 'wrong' })) } ]) {
      await expect(prepareV3InventoryLaneDispatch({ runDir: temp(), repoRoot: temp(), envInfo: env,
        runtimeConfig: {}, requestedLanes: 5, selectedUnits: [{ id: 'only-unit' }],
        authenticate: async () => authentication })).rejects.toThrow(/SETUP_BLOCKED/)
    }
  })

  it('preserves active reserved sessions while completing the authenticated pool', async () => {
    const runDir = temp()
    await ensureLanesAuthed({ runDir, envInfo: config(), lanes: 5, runCli: fakeCli })
    mkdirSync(join(runDir, 'dispatch'), { recursive: true })
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({ kind: 'scenario_start', id: 'active', attempt: 1 }) + '\n')
    const savedAuth = JSON.parse(readFileSync(join(runDir, 'lane_auth.json'), 'utf8'))
    writeFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), JSON.stringify([
      { unit_id: 'active', generation: 1, session: savedAuth.lanes[4].session },
    ]))
    const runCli = vi.fn(async (args, options) => fakeCli(args, options))
    const result = await ensureLanesAuthed({ runDir, envInfo: config(), lanes: 5, runCli,
      runnableUnits: [null, null, null, null, { id: 'active' }], onlyLanes: [1] })
    expect(result.lanes).toHaveLength(5)
    expect(runCli.mock.calls.some(([args]) => args.some((arg) => arg.includes('-w5')))).toBe(false)
  })

  it('failed fifth authentication blocks the complete pool and keeps redacted failure evidence', async () => {
    const runDir = temp()
    const runCli = async (args) => args.some((arg) => arg.endsWith('-w5'))
      ? { code: 1, stdout: '', stderr: '' } : fakeCli(args)
    await expect(ensureLanesAuthed({ runDir, envInfo: config(), lanes: 5, runCli })).rejects.toThrow(/SETUP_BLOCKED/)
    const saved = readFileSync(join(runDir, 'lane_auth.json'), 'utf8')
    expect(saved).toContain('failed')
    expect(saved).not.toContain('synthetic-lane-canary')
  })

  it('prepared-batch effect refuses serial downgrade and incomplete auth with zero screenshot effects', async () => {
    const runDir = temp()
    const ensureAuth = vi.fn(async () => ({ mode: 'parallel', lanes: successfulAuth(config()).lanes.slice(0, 4) }))
    const clearStagedScreenshots = vi.fn()
    const effect = { record: { lane_mode: 'serial' }, runDir, laneCount: 5,
      envConfig: config(), pendingLaneSessions: [], unitIds: [] }
    await expect(performDispatchEffect({ ensureAuth, clearStagedScreenshots }, effect)).rejects.toThrow(/SETUP_BLOCKED/)
    expect(ensureAuth).not.toHaveBeenCalled()
    await expect(performDispatchEffect({ ensureAuth, clearStagedScreenshots }, {
      ...effect, record: { lane_mode: 'parallel' },
    })).rejects.toThrow(/SETUP_BLOCKED/)
    expect(clearStagedScreenshots).not.toHaveBeenCalled()
  })

  it('classic dispatch rejects an invalid required pool before writing any manifest', async () => {
    const runDir = temp()
    await expect(prepareDispatchManifest({ runDir, run: {}, envInfo: config({ QA_LANE_5_PASS: '' }),
      env: {}, selected: [{ id: 'one' }], laneCount: 5, testable: [] })).rejects.toThrow(/SETUP_BLOCKED/)
  })
})
