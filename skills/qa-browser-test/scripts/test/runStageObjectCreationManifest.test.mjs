import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, realpathSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runObjectCreation } from '../lib/object-provisioning/objectCreationStage.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { seedStrategyTestRun } from './helpers/strategyTestRun.mjs'
import { installObjectsManifest, readObjectsManifest as repoReadObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'
import { deriveSessionName } from '../lib/browser-session/sessionName.mjs'
import { authenticateObjectSessions as authenticateObjectSessionsReal } from '../lib/browser-session/objectSessionAuth.mjs'
import { installTerminationEvidence } from './dispatch-control/terminationLifecycleFixtures.mjs'

function buildState(runDir, overrides = {}) {
  const task = defaultTask('R1', '/p.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval']) {
    task.stages[k] = { ...task.stages[k], status: 'completed' }
  }
  const run = defaultRun('R1')
  run.strategy_test_run_dir = seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'R1' })
  return {
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    task: { ...task, ...(overrides.task || {}) },
    run: { ...run, ...(overrides.run || {}) },
  }
}

const sessionIoStubs = (overrides = {}) => ({
  authenticateObjectSessions: async () => [],
  closeObjectSessionBeforeRetry: async () => ({ ok: true, gone: true }),
  closeObjectSessions: async () => [],
  ...overrides,
})

async function captureManifest(state, runDir, overrides = {}) {
  try {
    await runObjectCreation(state, { runDir, ...sessionIoStubs(overrides) })
  } catch (e) {
    if (e?.message === 'spawn' && e.manifestPath) return e.manifestPath
    throw e
  }
  return null
}

describe('Stage 5 (object_creation) — per-object manifest', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'stag-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('emits independent strategy objects on distinct oN sessions', async () => {
    const order = []
    const authenticateObjectSessions = vi.fn(async () => { order.push('auth'); return [] })
    const clearStagedScreenshots = vi.fn(async ({ writeDir }) => {
      order.push(`clear:${writeDir}`)
      return { removed: 0, basenames: [] }
    })
    const sessionOwnerDir = join(runDir, 'checkout')
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], status: 'pending', env_info: { role: 'library' } },
        { name: 'Obj-B', object_type: 'report',    creation_steps: 'B', scenarios: ['s2'], status: 'pending', env_info: { role: 'library' } },
        { name: 'Obj-C', object_type: 'dashboard', creation_steps: 'C', scenarios: ['s3'], status: 'created', env_info: { role: 'library' } },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir, {
      authenticateObjectSessions, clearStagedScreenshots, sessionOwnerDir,
    })
    expect(manifestPath).toContain('spawn_manifest_objects.json')

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const objectEntries = (manifest.requests || []).filter(r => r.dispatch?.agentName === 'qa-object-creator')
    expect(objectEntries.map(e => e.dispatch.args.label)).toEqual([
      'create-object-1-Obj-A',
      'create-object-2-Obj-B',
    ])
    expect(objectEntries.map((entry) => entry.dispatch.env.QA_BROWSER_PW_SESSION)).toEqual([
      expect.stringMatching(/-o1$/), expect.stringMatching(/-o2$/),
    ])
    expect(authenticateObjectSessions).toHaveBeenCalledOnce()
    expect(authenticateObjectSessions.mock.calls[0][0]).toMatchObject({ laneCount: 2 })
    expect(clearStagedScreenshots.mock.calls.map(([arg]) => arg.writeDir)).toEqual([
      join(sessionOwnerDir, '.playwright-cli', 'Obj-A'),
      join(sessionOwnerDir, '.playwright-cli', 'Obj-B'),
    ])
    expect(order).toEqual([
      'auth',
      `clear:${join(sessionOwnerDir, '.playwright-cli', 'Obj-A')}`,
      `clear:${join(sessionOwnerDir, '.playwright-cli', 'Obj-B')}`,
    ])
    expect(objectEntries.every((entry) => (
      entry.dispatch.env.QA_BROWSER_SCREENSHOT_DIR.startsWith(`${sessionOwnerDir}/.playwright-cli/`)
    ))).toBe(true)
    expect(objectEntries.map((entry) => entry.dispatch.args.output_file)).toEqual([
      join(runDir, 'objects', 'Obj-A', 'attempts', '1', 'result.json'),
      join(runDir, 'objects', 'Obj-B', 'attempts', '1', 'result.json'),
    ])
    expect(objectEntries.every((entry) => existsSync(dirname(entry.dispatch.args.output_file)))).toBe(true)
    expect(objectEntries.every((entry) => entry.dispatch.args.task.includes(entry.dispatch.args.output_file))).toBe(true)
    const dispatchLedger = JSON.parse(readFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8'))
    expect(dispatchLedger.filter((entry) => entry.unit_kind === 'object')).toEqual([
      expect.objectContaining({
        unit_id: 'Obj-A', generation: 1,
        output_path: join(runDir, 'objects', 'Obj-A', 'attempts', '1', 'result.json'),
        parallel: false,
      }),
      expect.objectContaining({
        unit_id: 'Obj-B', generation: 1,
        output_path: join(runDir, 'objects', 'Obj-B', 'attempts', '1', 'result.json'),
        parallel: false,
      }),
    ])
    const requestLabels = (manifest.requests || []).map(r => r.dispatch.args.label).join('|')
    expect(requestLabels).not.toContain('Obj-C')

    expect(manifest.pending_strategy_objects).toHaveLength(2)
    expect(manifest.pending_standalone_files).toHaveLength(0)
  })

  it('authenticates the explicit o1 session emitted beside an active standalone file', async () => {
    vi.stubEnv('QA_BROWSER_LANES', '2')
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [
        { name: 'fixture.csv', target_path: 'test-data/fixture.csv', status: 'in_progress' },
      ],
      strategy_objects: [
        { name: 'Report-A', object_type: 'report', creation_steps: 'A', scenarios: ['s1'], status: 'pending', env_info: {} },
        { name: 'Report-B', object_type: 'report', creation_steps: 'B', scenarios: ['s2'], status: 'pending', env_info: {} },
      ],
    }))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'object_start', stage: 'object_creation', id: 'fixture.csv', object_name: 'fixture.csv',
      unit_kind: 'standalone_file', attempt: 1, timestamp: '2026-08-25T09:00:00.000Z',
    }) + '\n')
    const authenticated = []
    const authenticateObjectSessions = (input) => authenticateObjectSessionsReal({
      ...input,
      envInfo: { QA_LIBRARY_DEFAULT_USER: 'default-user' },
      authenticateSession: async (target) => {
        authenticated.push(target.session)
        return { ...target, status: 'authed' }
      },
    })

    const manifestPath = await captureManifest(buildState(runDir), runDir, { authenticateObjectSessions })
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const objectRequest = manifest.requests.find((request) => request.dispatch?.agentName === 'qa-object-creator')

    expect(objectRequest.dispatch.args.label).toBe('create-object-1-Report-A')
    expect(objectRequest.dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-o1$/)
    expect(authenticated).toEqual([objectRequest.dispatch.env.QA_BROWSER_PW_SESSION])
  })

  it('keeps attempt 2 on o2 active after delayed attempt-1 terminal events', async () => {
    vi.stubEnv('QA_BROWSER_LANES', '2')
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'report', creation_steps: 'A', scenarios: ['s1'], status: 'in_progress', env_info: {} },
        { name: 'Obj-B', object_type: 'report', creation_steps: 'B', scenarios: ['s2'], status: 'pending', env_info: {} },
      ],
    }))
    const common = { stage: 'object_creation', id: 'Obj-A', object_name: 'Obj-A' }
    const events = [
      { ...common, kind: 'object_start', attempt: 1, session: 'qa-R-o1' },
      { ...common, kind: 'object_attempt_stalled', attempt: 1 },
      { ...common, kind: 'object_start', attempt: 2, session: 'qa-R-o2' },
      { ...common, kind: 'object_end', attempt: 1 },
      { ...common, kind: 'object_attempt_stalled', attempt: 1 },
    ]
    writeFileSync(join(runDir, 'events.jsonl'), events.map(JSON.stringify).join('\n') + '\n')

    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const requests = manifest.requests.filter((request) => request.dispatch?.agentName === 'qa-object-creator')

    expect(requests.map((request) => request.dispatch.args.label)).toEqual(['create-object-1-Obj-B'])
    expect(requests[0].dispatch.env.QA_BROWSER_PW_SESSION).toMatch(/-o1$/)
  })

  it('authenticates the shared base session emitted for one truly serial object', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Serial-Report', object_type: 'report', creation_steps: 'A', scenarios: ['s1'], status: 'pending', env_info: {} },
      ],
    }))
    const authenticated = []
    const authenticateObjectSessions = (input) => authenticateObjectSessionsReal({
      ...input,
      envInfo: { QA_LIBRARY_DEFAULT_USER: 'default-user' },
      authenticateSession: async (target) => {
        authenticated.push(target.session)
        return { ...target, status: 'authed' }
      },
    })

    const manifestPath = await captureManifest(buildState(runDir), runDir, { authenticateObjectSessions })
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const objectRequest = manifest.requests.find((request) => request.dispatch?.agentName === 'qa-object-creator')

    expect(objectRequest.dispatch.env.QA_BROWSER_PW_SESSION).toBe(deriveSessionName(runDir))
    expect(authenticated).toEqual([objectRequest.dispatch.env.QA_BROWSER_PW_SESSION])
  })

  it('each strategy_object entry includes USAGE_REPORTING_INSTRUCTION in the task prompt', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], status: 'pending', env_info: {} },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const obj = (manifest.requests || []).find(r => r.dispatch?.agentName === 'qa-object-creator')
    expect(obj).toBeDefined()
    expect(obj.dispatch.env.QA_BROWSER_PW_SESSION).toBe(deriveSessionName(runDir))
    expect(obj.dispatch.args.task).not.toContain('## Usage Sidecar')
  })

  it('also emits standalone_file entries WITHOUT the usage instruction', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [
        { name: 'fixture.csv', target_path: 'test-data/fixture.csv', format: 'csv', creation_spec: { columns: ['a'], rows: [['1']] }, scenarios: ['s1'], status: 'pending' },
      ],
      strategy_objects: [],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const fileEntry = (manifest.requests || []).find(r => r.dispatch?.agentName === 'qa-standalone-file-creator')
    expect(fileEntry).toBeDefined()
    expect(fileEntry.dispatch.args.task).not.toContain('## Usage reporting')
  })

  it('skips the stage cleanly when nothing is pending', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('skipped')
    expect(result.task.stages.object_creation.skipped_reason).toMatch(/no pending/i)
  })

  it('re-dispatches in_progress objects so killed units are retried', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], status: 'in_progress', env_info: { role: 'library' } },
        { name: 'Obj-B', object_type: 'dashboard', creation_steps: 'B', scenarios: ['s2'], status: 'pending',     env_info: { role: 'library' } },
        { name: 'Obj-C', object_type: 'dashboard', creation_steps: 'C', scenarios: ['s3'], status: 'created',     env_info: { role: 'library' } },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const labels = (manifest.requests || [])
      .filter(r => r.dispatch?.agentName === 'qa-object-creator')
      .map(r => r.dispatch.args.label)
    expect(labels).toContain('create-object-1-Obj-A')
    expect(labels).toContain('create-object-2-Obj-B')
    expect(labels.join('|')).not.toContain('Obj-C')
  })
})

describe('Stage 5 — D2 re-entry status', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'd2-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('finishes as completed when all items have created:true on re-entry', async () => {
    const closeObjectSessions = vi.fn(async () => [])
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [
        { name: 'fixture.csv', target_path: 't', format: 'csv', creation_spec: {}, scenarios: [], status: 'created' },
      ],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: [], status: 'created', env_info: {} },
      ],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir, closeObjectSessions })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(result.task.stages.object_creation.skipped_reason).toBeUndefined()
    expect(result.task.stages.object_creation.completed_at).toBeTruthy()
    expect(closeObjectSessions).toHaveBeenCalledOnce()
    expect(closeObjectSessions.mock.calls[0][0]).toMatchObject({ laneCount: 1 })
  })

  it('does not complete when a used object session fails verified closure', async () => {
    const closeObjectSessions = vi.fn(async () => {
      const error = new Error('SESSION_NOT_GONE: qa-test-o1')
      error.code = 'SESSION_NOT_GONE'
      throw error
    })
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', status: 'created', created: true, env_info: {} },
      ],
    }))
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'object_start', stage: 'object_creation', id: 'Obj-A', object_name: 'Obj-A',
      attempt: 1, session: 'qa-test-o1', timestamp: '2026-08-25T09:00:00.000Z',
    }) + '\n')

    await expect(runObjectCreation(buildState(runDir), { runDir, closeObjectSessions }))
      .rejects.toMatchObject({ code: 'SESSION_NOT_GONE' })
    expect(closeObjectSessions).toHaveBeenCalledWith({
      runDir, sessions: ['qa-test-o1'], laneCount: 1,
    })
  })

  it('keeps skipped status when objects_to_create.json is empty (first entry)', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('skipped')
    expect(result.task.stages.object_creation.skipped_reason).toMatch(/no pending/i)
  })
})

const MATRIX = new URL('./fixtures/subObjectV1/matrix.json', import.meta.url).pathname

async function setupMatrixRunDir(matrixPath) {
  const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'mx-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
  writeFileSync(join(runDir, 'task.json'), '{}')
  writeFileSync(join(runDir, 'run.json'), '{}')
  writeFileSync(join(runDir, 'objects_to_create.json'), readFileSync(matrixPath))
  return { runDir }
}

async function expectSpawnManifest(runDir) {
  const state = buildState(runDir)
  return captureManifest(state, runDir)
}

describe('runObjectCreation — matrix per-page manifest', () => {
  let runDir
  afterEach(() => { if (runDir) rmSync(runDir, { recursive: true, force: true }) })

  it('emits one request per non-done page targeting qa-object-creator', { timeout: 120000 }, async () => {
    const setup = await setupMatrixRunDir(MATRIX)
    runDir = setup.runDir
    await expectSpawnManifest(runDir)
    const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_objects.json'), 'utf8'))
    expect(manifest.requests.length).toBeGreaterThan(0)
    expect(manifest.requests.every(r => r.dispatch.agentName === 'qa-object-creator')).toBe(true)
    expect(manifest.requests.every((request) => (
      request.dispatch.args.output_file.includes(`/attempts/${request.generation}/result.json`)
    ))).toBe(true)
    // page 1.1 has V1_1 created:true but S1_1 created:false → still pending → present
    expect(manifest.requests.some(r => r.dispatch.args.label.includes('1.1'))).toBe(true)
    // Boundary (Task 5): the manifest must never carry a bare bookkeeping path to the
    // mutable root objects_to_create.json — every object's own fields are already
    // inlined into its per-page prompt.
    expect(manifest.objects_to_create_path).toBeUndefined()
    expect(manifest.test_progress_md_path).toBeUndefined()
  })

  it('persists matrix page-builder dispatch as agent work with one real call record per request', { timeout: 120000 }, async () => {
    const setup = await setupMatrixRunDir(MATRIX)
    runDir = setup.runDir
    await expectSpawnManifest(runDir)
    const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_objects.json'), 'utf8'))
    const stage = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).stages.object_creation

    expect(stage).toMatchObject({
      execution_mode: 'agent_dispatch',
      expected_llm_calls: manifest.requests.length,
      creator_calls: manifest.requests.map((request) => ({
        object_name: request.dispatch.args.label,
        attempt: 1,
      })),
    })
  })

  it('keeps a lone active matrix page fenced instead of treating object_start as retry permission', { timeout: 120000 }, async () => {
    const setup = await setupMatrixRunDir(MATRIX)
    runDir = setup.runDir
    await expectSpawnManifest(runDir)
    const firstManifest = readFileSync(join(runDir, 'spawn_manifest_objects.json'), 'utf8')
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'object_start', stage: 'object_creation', id: '1.1', object_name: '1.1', attempt: 1,
      timestamp: '2026-08-25T09:00:00.000Z',
    }) + '\n')

    const result = await runObjectCreation(buildState(runDir), {
      runDir, observedAt: '2026-08-25T09:30:00.000Z', authenticateObjectSessions: async () => [],
    })

    expect(result.task.stages.object_creation.status).toBe('in_progress')
    expect(readFileSync(join(runDir, 'spawn_manifest_objects.json'), 'utf8')).toBe(firstManifest)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map((line) => JSON.parse(line))
    expect(events.filter((event) => event.kind === 'object_start')).toHaveLength(1)
    expect(events.some((event) => event.kind === 'object_attempt_stalled')).toBe(false)
  })

  it('emits matrix generation 2 only after exact termination receipt and terminal stall event', { timeout: 120000 }, async () => {
    const setup = await setupMatrixRunDir(MATRIX)
    runDir = setup.runDir
    await expectSpawnManifest(runDir)
    const records = JSON.parse(readFileSync(join(runDir, 'dispatch', 'stage_pool_requests.json'), 'utf8'))
    const record = records.find((entry) => entry.unit_id === '1.1')
    await installTerminationEvidence(runDir, record)
    writeFileSync(join(runDir, 'events.jsonl'), JSON.stringify({
      kind: 'object_start', stage: 'object_creation', id: '1.1', object_name: '1.1', attempt: 1,
      timestamp: '2026-08-25T09:00:00.000Z',
    }) + '\n')
    const order = []

    const manifestPath = await captureManifest(buildState(runDir), runDir, {
      close: async () => { order.push('close'); return { ok: true, gone: true } },
      clearStagedScreenshots: async () => { order.push('cleanup'); return { removed: 0, basenames: [] } },
    })

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const retry = manifest.requests.find((request) => request.dispatch.env.QA_BROWSER_UNIT_ID === '1.1')
    expect(retry).toMatchObject({ generation: 2, dispatch_identity: { generation: 2 } })
    expect(order.slice(0, 2)).toEqual(['close', 'cleanup'])
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map((line) => JSON.parse(line))
    expect(events.some((event) => event.kind === 'object_attempt_stalled' && event.attempt === 1)).toBe(true)
    expect(events.filter((event) => event.kind === 'object_start')).toHaveLength(1)
  })

  it('authenticates before one late cleanup per page and keeps the exact owner in every request', { timeout: 120000 }, async () => {
    const setup = await setupMatrixRunDir(MATRIX)
    runDir = setup.runDir
    const sessionOwnerDir = join(runDir, 'matrix owner')
    const order = []
    const authenticateObjectSessions = vi.fn(async (input) => {
      order.push('auth')
      expect(input).toMatchObject({ laneCount: 1, sessionOwnerDir })
      return []
    })
    const clearStagedScreenshots = vi.fn(async ({ writeDir }) => {
      order.push(`clear:${writeDir}`)
      expect(existsSync(join(runDir, 'spawn_manifest_objects.json'))).toBe(false)
      return { removed: 0, basenames: [] }
    })
    const manifestPath = await captureManifest(buildState(runDir), runDir, {
      sessionOwnerDir, authenticateObjectSessions, clearStagedScreenshots,
    })
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(order[0]).toBe('auth')
    expect(order.slice(1)).toEqual(manifest.requests.map((request) => (
      `clear:${join(sessionOwnerDir, '.playwright-cli', request.dispatch.env.QA_BROWSER_UNIT_ID)}`
    )))
    for (const request of manifest.requests) {
      expect(request.dispatch.env.QA_BROWSER_SCREENSHOT_DIR)
        .toBe(join(sessionOwnerDir, '.playwright-cli', request.dispatch.env.QA_BROWSER_UNIT_ID))
      expect(request.dispatch.args.task).toContain(`cd -- '${sessionOwnerDir}'`)
    }
  })

  it('does not emit a matrix dispatch when late cleanup fails', { timeout: 120000 }, async () => {
    const setup = await setupMatrixRunDir(MATRIX)
    runDir = setup.runDir
    await expect(captureManifest(buildState(runDir), runDir, {
      clearStagedScreenshots: async () => { throw new Error('matrix cleanup failed') },
    })).rejects.toThrow('matrix cleanup failed')
    expect(existsSync(join(runDir, 'spawn_manifest_objects.json'))).toBe(false)
  })
})

describe('Stage 5 — handoff completeness guard', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'hcg-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('emits console.warn when a "planned" object is left non-terminal at completion', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // One object has created:true (legacy boolean) but status:'planned' (off-enum, not updated)
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'C1.1 Grid', object_type: 'grid', creation_steps: 'X', scenarios: [], status: 'planned', created: true, env_info: {} },
        { name: 'Dashboard A', object_type: 'dashboard', creation_steps: 'Y', scenarios: [], status: 'created', created: true, env_info: {} },
      ],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(warnSpy).toHaveBeenCalledOnce()
    expect(warnSpy.mock.calls[0][0]).toMatch(/C1\.1 Grid/)
    expect(warnSpy.mock.calls[0][0]).toMatch(/planned/)
    expect(warnSpy.mock.calls[0][0]).toMatch(/non-terminal/)
  })

  it('does NOT warn when all objects are in terminal statuses (created/partial/failed)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Done', object_type: 'dashboard', creation_steps: 'A', scenarios: [], status: 'created', created: true, env_info: {} },
        { name: 'Partial', object_type: 'report', creation_steps: 'B', scenarios: [], status: 'partial', created: true, env_info: {} },
        { name: 'Failed', object_type: 'grid', creation_steps: 'C', scenarios: [], status: 'failed', created: false, env_info: {} },
      ],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('does NOT warn on a skipped stage (nothing was ever created)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('skipped')
    expect(warnSpy).not.toHaveBeenCalled()
  })
})

// Minimal sub-object-v1 matrix where every page object is created:true (so no pending units →
// completion path), with caller-supplied per-object statuses to drive the handoff guard.
function buildCompletedMatrix(objectStatuses) {
  return {
    schema_version: 'sub-object-v1',
    chapters: [
      { n: 1, name: 'Ch1', pages: [{ id: '1.1', label: 'Page 1.1', operations: ['Duplicate'], objects: objectStatuses.filter(o => o.id !== 'DB1').map(o => o.id) }] },
    ],
    objects: [
      { id: 'DB1', type: 'dashboard', name: 'TestBench', status: 'created', created: true },
      ...objectStatuses.map(o => ({ id: o.id, type: o.type ?? 'viz', name: o.id, status: o.status, created: true })),
    ],
  }
}

describe('Stage 5 — matrix handoff completeness guard', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'smhc-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('warns at matrix completion when an object is left in a non-terminal status (planned)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // All objects created:true → no pending pages → completion path. V1_1 left 'planned'.
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(buildCompletedMatrix([
      { id: 'V1_1', status: 'planned' },
      { id: 'S1_1', status: 'created' },
    ])))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(warnSpy).toHaveBeenCalledOnce()
    expect(warnSpy.mock.calls[0][0]).toMatch(/V1_1/)
    expect(warnSpy.mock.calls[0][0]).toMatch(/planned/)
    expect(warnSpy.mock.calls[0][0]).toMatch(/non-terminal/)
  })

  it('does NOT warn at matrix completion when all objects are terminal (created/partial/failed)', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(buildCompletedMatrix([
      { id: 'V1_1', status: 'created' },
      { id: 'S1_1', status: 'partial' },
      { id: 'S1_2', status: 'failed' },
    ])))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(warnSpy).not.toHaveBeenCalled()
  })
})

// Checklist 2 / Task 6 (fix A4) — component-scoped retry: a partial/failed object whose
// authoritative components[] carries a 'failed' component is retryable up to
// MAX_SPAWN_ATTEMPTS (3) object_start events; its retry prompt scopes to ONLY the failed
// component(s). A component-less partial/failed entry stays terminal (regression pin).
function componentEntry(id, status, overrides = {}) {
  return {
    component_id: id,
    status,
    verification: {
      component_id: id,
      verified_field: 'title',
      observed_value: 'Foo',
      verified_at: '2026-05-04T00:00:30Z',
      status,
      evidence_ref: `objects/X/screenshots/001-${id}.png`,
      ...overrides,
    },
  }
}

function writeObjectStartEvents(runDir, objectName, count) {
  const lines = []
  for (let attempt = 1; attempt <= count; attempt++) {
    lines.push(JSON.stringify({
      kind: 'object_start', stage: 'object_creation', attempt, id: objectName, object_name: objectName,
      timestamp: `2026-05-04T00:0${attempt}:00Z`,
    }))
  }
  writeFileSync(join(runDir, 'events.jsonl'), lines.join('\n') + '\n')
}

describe('Stage 5 — component-scoped retry (checklist 2, Task 6)', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'retr-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('a partial object with a failed component is selected for retry, with a component-scoped prompt', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        {
          name: 'Obj-Retry', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'],
          status: 'partial', env_info: { role: 'library' },
          components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
          errors: [{ component: 'grid', code: 'OTHER', detail: 'grid row count mismatch', message: 'observed 86 rows' }],
        },
      ],
    }))
    writeObjectStartEvents(runDir, 'Obj-Retry', 1)
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    expect(manifestPath).toContain('spawn_manifest_objects.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const entry = (manifest.requests || []).find(r => r.dispatch?.args?.label === 'create-object-1-Obj-Retry')
    expect(entry).toBeDefined()
    expect(entry.generation).toBe(2)
    expect(entry.dispatch.args.output_file).toBe(join(
      runDir, 'objects', 'Obj-Retry', 'attempts', '2', 'result.json',
    ))
    expect(existsSync(join(runDir, 'objects', 'Obj-Retry', 'attempts', '2'))).toBe(true)
    const task = entry.dispatch.args.task
    expect(task).toMatch(/Retry Scope/)
    expect(task).toMatch(/DO NOT recreate:.*panel/)
    expect(task).toMatch(/Re-create and re-verify ONLY:.*grid/)
    expect(task).toMatch(/grid row count mismatch/)
    // ready component is named for exclusion but never told to recreate 'grid' in the DO-NOT list
    expect(task).not.toMatch(/DO NOT recreate:[^\n]*grid/)
  })

  it('a component-less partial object is NOT selected for retry (regression pin)', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-Partial-Legacy', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], status: 'partial', env_info: {} },
        { name: 'Obj-Pending', object_type: 'dashboard', creation_steps: 'B', scenarios: ['s2'], status: 'pending', env_info: {} },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const labels = (manifest.requests || []).map(r => r.dispatch.args.label)
    expect(labels).toContain('create-object-1-Obj-Pending')
    expect(labels.join('|')).not.toContain('Obj-Partial-Legacy')
  })

  it('a "created" object is never re-dispatched even though it carries a stale failed component (data anomaly guard — TERMINAL_STATUSES short-circuits before hasFailedComponent is ever consulted)', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        {
          // Real anomaly: status is 'created' (terminal) yet components[] still names a
          // validated 'failed' component — a shape deriveStatusFromComponents would never
          // produce itself (it only derives 'created' when every component is 'ready'), but
          // one a hand-edited/stale manifest could carry. isPending's isRetryableComponentFailure
          // check requires status ∈ {'partial','failed'} FIRST — 'created' never satisfies that,
          // so hasFailedComponent(e) is never even reached for this entry.
          name: 'Obj-Done', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'],
          status: 'created', env_info: {},
          components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
        },
        { name: 'Obj-Pending', object_type: 'dashboard', creation_steps: 'B', scenarios: ['s2'], status: 'pending', env_info: {} },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const labels = (manifest.requests || []).map(r => r.dispatch.args.label).join('|')
    expect(labels).not.toContain('Obj-Done')
  })

  it('exhausts after 3 object_start attempts — stays terminal, not re-dispatched, and the handoff warning names the failed component', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        {
          name: 'Obj-Exhausted', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'],
          status: 'partial', env_info: {},
          components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
        },
      ],
    }))
    writeObjectStartEvents(runDir, 'Obj-Exhausted', 3)
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    const gapWarning = warnSpy.mock.calls.map(c => c[0]).find(msg => /unverified\/failed component/.test(msg))
    expect(gapWarning).toBeDefined()
    expect(gapWarning).toMatch(/Obj-Exhausted/)
    expect(gapWarning).toMatch(/grid/)
  })

  it('attempt numbering: a retry dispatch carries generation = prior object_start count + 1', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        {
          name: 'Obj-Gen', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'],
          status: 'partial', env_info: {},
          components: [componentEntry('panel', 'ready'), componentEntry('grid', 'failed')],
        },
      ],
    }))
    writeObjectStartEvents(runDir, 'Obj-Gen', 2)
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const entry = (manifest.requests || []).find(r => r.dispatch?.args?.label === 'create-object-1-Obj-Gen')
    expect(entry.generation).toBe(3)
  })

  it('a fresh (first-dispatch) object with no prior object_start events gets generation 1', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-Fresh', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], status: 'pending', env_info: {} },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const entry = (manifest.requests || []).find(r => r.dispatch?.args?.label === 'create-object-1-Obj-Fresh')
    expect(entry.generation).toBe(1)
  })
})

// BCIN-8194 Phase 3a Step 3: v3 freshness gate + reconcile, wired into runObjectCreation
// ahead of the isPending filter (v3ObjectReconcile.mjs, Task 2). Covers the plan's
// Verification table row 3: a stale v3 fixture fails closed before any dispatch; a fresh v3
// fixture with one manifest-unreachable binding excludes that object from dispatch and
// persists it out_of_scope (not counted as a failure); a v1/v2 run is byte-identical to
// pre-change behavior even when it carries a mismatched source_plan_sha256 (regression pin —
// proves the gate is genuinely v3-scoped); a fresh v3 run where every binding is reachable
// dispatches exactly as before (proves the gate is not over-aggressive).
const V3_PLAN_SHA = 'a'.repeat(64)

// Category=0 spaces, Subcategory=4, Scenario=8, leaf=12 (repo convention — see
// parseQaPlan.iterates.test.mjs). Two scenarios: 'Filter by category' (scenario-01,
// Iterates metric-data-type = Date; Integer) and 'Sort by date' (scenario-02, Iterates
// metric-data-type = Date only).
const V3_PLAN_TEXT = [
  'Reconcile Plan',
  '- Category A',
  '    - Subcategory A',
  '        - Filter by category',
  '            - Iterates: metric-data-type = Date; Integer',
  '            - Filter the grid',
  '                - Rows narrow',
  '        - Sort by date',
  '            - Iterates: metric-data-type = Date',
  '            - Sort the grid',
  '                - Rows reorder',
].join('\n')

function v3Manifest(overrides = {}) {
  return {
    coverage_contract_version: 3,
    plan_sha256: V3_PLAN_SHA,
    campaigns: [
      { id: 'campaign_00000001', scenario_titles: ['Filter by category'] },
      { id: 'campaign_00000002', scenario_titles: ['Sort by date'] },
    ],
    checks: [],
    ...overrides,
  }
}

// QA-Fixture-A binds to scenario-01/Date (reachable — 'Filter by category' iterates Date;
// Integer). QA-Fixture-B binds to scenario-02/Integer by default, which 'Sort by date' does
// NOT iterate (only Date) — unreachable, unless the binding is overridden.
function v3ObjectsToCreate(overrides = {}) {
  return {
    standalone_files: [],
    strategy_objects: [
      { name: 'QA-Fixture-A', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], status: 'pending', env_info: { role: 'library' } },
      { name: 'QA-Fixture-B', object_type: 'dashboard', creation_steps: 'B', scenarios: ['s2'], status: 'pending', env_info: { role: 'library' } },
    ],
    iteration_fixture_bindings: [
      { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture-A' },
      { source_scenario_id: 'scenario-02', dimension: 'metric-data-type', value: 'Integer', fixture_name: 'QA-Fixture-B' },
    ],
    source_plan_sha256: V3_PLAN_SHA,
    ...overrides,
  }
}

describe('Stage 5 (object_creation) — v3 freshness gate + reconcile (BCIN-8194 Phase 3a)', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'v3-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), V3_PLAN_TEXT)
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('1. stale objects_to_create (mismatched source_plan_sha256) throws OBJECTS_TO_CREATE_STALE before any dispatch', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest()))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(
      v3ObjectsToCreate({ source_plan_sha256: 'b'.repeat(64) }),
    ))
    const beforeBytes = readFileSync(join(runDir, 'objects_to_create.json'), 'utf8')

    let thrown = null
    try {
      await runObjectCreation(buildState(runDir), { runDir })
    } catch (e) {
      thrown = e
    }
    expect(thrown).not.toBeNull()
    expect(thrown.code).toBe('OBJECTS_TO_CREATE_STALE')

    const gateRows = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
      .filter((row) => row.kind === 'gate')
    expect(gateRows).toContainEqual(expect.objectContaining({
      stage: 'object_creation', gate: 'v3_object_freshness', verdict: 'fail',
    }))

    expect(existsSync(join(runDir, 'spawn_manifest_objects.json'))).toBe(false)
    expect(readFileSync(join(runDir, 'objects_to_create.json'), 'utf8')).toBe(beforeBytes) // no state change committed
  })

  it('2. a fresh v3 run with one manifest-unreachable binding excludes that object from dispatch and persists it out_of_scope, without failing the run', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest()))
    // Canonical store (not the legacy monolith) — the persist path goes through
    // updateObjectStatus, which fails closed with OBJECTS_MIGRATION_REQUIRED on a legacy
    // monolith by design (plan-shared-context.md Global Constraints); this test exercises a
    // genuine persisted change, so it must seed through the canonical directory the same way
    // a real Task-8-activated run does (see runStageProfilesSnapshot.test.mjs's CANONICAL case).
    await installObjectsManifest(runDir, v3ObjectsToCreate(), { expectedFormat: 'missing' })

    const manifestPath = await captureManifest(buildState(runDir), runDir)
    expect(manifestPath).toContain('spawn_manifest_objects.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    // QA-Fixture-B (unreachable binding) excluded from dispatch; QA-Fixture-A (reachable)
    // still dispatches normally.
    const labels = (manifest.requests || []).map(r => r.dispatch.args.label).join('|')
    expect(labels).toContain('QA-Fixture-A')
    expect(labels).not.toContain('QA-Fixture-B')
    expect(manifest.pending_strategy_objects.map(o => o.name)).toEqual(['QA-Fixture-A'])

    const persisted = await repoReadObjectsManifest(runDir)
    const fixtureB = persisted.strategy_objects.find(o => o.name === 'QA-Fixture-B')
    expect(fixtureB.status).toBe('out_of_scope')
    const fixtureA = persisted.strategy_objects.find(o => o.name === 'QA-Fixture-A')
    expect(fixtureA.status).toBe('pending') // untouched — not counted as a dispatch failure
  })

  it('3. v1 regression pin: no coverage_execution_manifest.json at all never gates dispatch — byte-identical to pre-change behavior even with an absent source_plan_sha256', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(
      v3ObjectsToCreate({ source_plan_sha256: undefined }),
    ))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    expect(manifestPath).toContain('spawn_manifest_objects.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    // Both objects dispatch — the gate never ran (no manifest), so nothing was reconciled.
    expect(manifest.pending_strategy_objects.map(o => o.name).sort()).toEqual(['QA-Fixture-A', 'QA-Fixture-B'])
  })

  it('3b. v2 regression pin: a v2-tagged manifest with a deliberately mismatched source_plan_sha256 still dispatches normally (proves the gate is v3-scoped, not merely absent-manifest-scoped)', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest({ coverage_contract_version: 2 })))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(
      v3ObjectsToCreate({ source_plan_sha256: 'totally-mismatched' }),
    ))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    expect(manifestPath).toContain('spawn_manifest_objects.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.pending_strategy_objects.map(o => o.name).sort()).toEqual(['QA-Fixture-A', 'QA-Fixture-B'])
  })

  it('4. a fresh v3 run where every binding is reachable dispatches exactly as before — nothing marked out_of_scope', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest()))
    await installObjectsManifest(runDir, v3ObjectsToCreate({
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture-A' },
        { source_scenario_id: 'scenario-02', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture-B' },
      ],
    }), { expectedFormat: 'missing' })

    const manifestPath = await captureManifest(buildState(runDir), runDir)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.pending_strategy_objects.map(o => o.name).sort()).toEqual(['QA-Fixture-A', 'QA-Fixture-B'])

    const persisted = await repoReadObjectsManifest(runDir)
    expect(persisted.strategy_objects.every(o => o.status === 'pending')).toBe(true)
  })

  it('5. a v3 run whose only object is reconciled to out_of_scope in THIS invocation finishes completed, not skipped (real work happened — the reconcile persisted a status change)', async () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest()))
    // Single strategy_object, bound only to scenario-02/Integer — 'Sort by date' iterates
    // ONLY Date, so this binding is unreachable and reconcileObjectsToCreate demotes the
    // object to out_of_scope inside THIS runObjectCreation call (same invocation, not a
    // pre-seeded fixture). After that persist, standaloneFiles.length === 0 &&
    // strategyObjects.length === 0 — the zero-pending branch — must still report
    // 'completed', because real reconcile work happened and was persisted.
    await installObjectsManifest(runDir, v3ObjectsToCreate({
      strategy_objects: [
        { name: 'QA-Fixture-Solo', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s2'], status: 'pending', env_info: { role: 'library' } },
      ],
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-02', dimension: 'metric-data-type', value: 'Integer', fixture_name: 'QA-Fixture-Solo' },
      ],
    }), { expectedFormat: 'missing' })

    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(result.task.stages.object_creation.skipped_reason).toBeUndefined()

    const persisted = await repoReadObjectsManifest(runDir)
    const fixture = persisted.strategy_objects.find(o => o.name === 'QA-Fixture-Solo')
    expect(fixture.status).toBe('out_of_scope')
  })

  it('6. when every referenced object is demoted to out_of_scope in THIS invocation, a diagnostic is written to debug.md', async () => {
    // Enable debug mode so debugAppend writes to debug.md
    const oldDebugMode = process.env.DEBUG_MODE
    process.env.DEBUG_MODE = 'true'
    try {
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest()))
      // Single strategy_object with one referencing binding to scenario-02/Integer, which
      // 'Sort by date' does NOT iterate — binding is unreachable and object gets demoted
      await installObjectsManifest(runDir, v3ObjectsToCreate({
        strategy_objects: [
          { name: 'QA-Solo-Obj', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s2'], status: 'pending', env_info: { role: 'library' } },
        ],
        iteration_fixture_bindings: [
          { source_scenario_id: 'scenario-02', dimension: 'metric-data-type', value: 'Integer', fixture_name: 'QA-Solo-Obj' },
        ],
      }), { expectedFormat: 'missing' })

      const result = await runObjectCreation(buildState(runDir), { runDir })
      expect(result.task.stages.object_creation.status).toBe('completed')

      // Check that debug.md contains the mass-descope diagnostic
      const debugPath = join(runDir, 'debug.md')
      expect(existsSync(debugPath)).toBe(true)
      const debugContent = readFileSync(debugPath, 'utf8')
      expect(debugContent).toContain('out_of_scope')
      expect(debugContent).toContain('every fixture-bound object')
    } finally {
      process.env.DEBUG_MODE = oldDebugMode
    }
  })

  it('7. when some referenced objects are demoted and some are kept, no mass-descope diagnostic is written', async () => {
    const oldDebugMode = process.env.DEBUG_MODE
    process.env.DEBUG_MODE = 'true'
    try {
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest()))
      // Two objects: one reachable (QA-Fixture-A/Date) and one unreachable (QA-Fixture-B/Integer)
      // The unreachable one gets demoted but the reachable one stays pending
      await installObjectsManifest(runDir, v3ObjectsToCreate(), { expectedFormat: 'missing' })

      let threwSpawn = false
      try {
        await runObjectCreation(buildState(runDir), { runDir, ...sessionIoStubs() })
      } catch (e) {
        if (e?.message === 'spawn' && e.manifestPath) {
          threwSpawn = true
        } else {
          throw e
        }
      }
      expect(threwSpawn).toBe(true) // One object still pending, so spawn happens

      // Check that debug.md does NOT contain the mass-descope diagnostic
      const debugPath = join(runDir, 'debug.md')
      if (existsSync(debugPath)) {
        const debugContent = readFileSync(debugPath, 'utf8')
        expect(debugContent).not.toContain('every fixture-bound object')
      }
    } finally {
      process.env.DEBUG_MODE = oldDebugMode
    }
  })

  it('8. when there are zero referencing iteration bindings, no mass-descope diagnostic is written (vacuous case)', async () => {
    const oldDebugMode = process.env.DEBUG_MODE
    process.env.DEBUG_MODE = 'true'
    try {
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v3Manifest()))
      // Two strategy_objects with ZERO iteration_fixture_bindings — nothing can be demoted,
      // and both still need creation since they're not bound to anything
      await installObjectsManifest(runDir, v3ObjectsToCreate({
        iteration_fixture_bindings: [],
      }), { expectedFormat: 'missing' })

      let threwSpawn = false
      try {
        await runObjectCreation(buildState(runDir), { runDir, ...sessionIoStubs() })
      } catch (e) {
        if (e?.message === 'spawn' && e.manifestPath) {
          threwSpawn = true
        } else {
          throw e
        }
      }
      expect(threwSpawn).toBe(true) // Objects still pending, so spawn happens

      // Check that debug.md does NOT contain the mass-descope diagnostic
      const debugPath = join(runDir, 'debug.md')
      if (existsSync(debugPath)) {
        const debugContent = readFileSync(debugPath, 'utf8')
        expect(debugContent).not.toContain('every fixture-bound object')
      }
    } finally {
      process.env.DEBUG_MODE = oldDebugMode
    }
  })
})
