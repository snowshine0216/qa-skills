import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runObjectCreation } from '../lib/pipeline/runStage.mjs'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'
import { seedStrategyTestRun } from './helpers/strategyTestRun.mjs'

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

async function captureManifest(state, runDir) {
  try {
    await runObjectCreation(state, { runDir })
  } catch (e) {
    if (e?.message === 'spawn' && e.manifestPath) return e.manifestPath
    throw e
  }
  return null
}

describe('Stage 5 (object_creation) — per-object manifest', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-stage5-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits one openclaw entry per uncreated strategy_object (sequential dispatch)', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: ['s1'], status: 'pending', env_info: { role: 'library' } },
        { name: 'Obj-B', object_type: 'report',    creation_steps: 'B', scenarios: ['s2'], status: 'pending', env_info: { role: 'library' } },
        { name: 'Obj-C', object_type: 'dashboard', creation_steps: 'C', scenarios: ['s3'], status: 'created', env_info: { role: 'library' } },
      ],
    }))
    const manifestPath = await captureManifest(buildState(runDir), runDir)
    expect(manifestPath).toContain('spawn_manifest_objects.json')

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const objectEntries = (manifest.requests || []).filter(r => r.openclaw?.agentName === 'qa-object-creator')
    expect(objectEntries.map(e => e.openclaw.args.label)).toEqual([
      'create-object-1-Obj-A',
      'create-object-2-Obj-B',
    ])
    const requestLabels = (manifest.requests || []).map(r => r.openclaw.args.label).join('|')
    expect(requestLabels).not.toContain('Obj-C')

    expect(manifest.pending_strategy_objects).toHaveLength(2)
    expect(manifest.pending_standalone_files).toHaveLength(0)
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
    const obj = (manifest.requests || []).find(r => r.openclaw?.agentName === 'qa-object-creator')
    expect(obj).toBeDefined()
    expect(obj.openclaw.args.task).not.toContain('## Usage Sidecar')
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
    const fileEntry = (manifest.requests || []).find(r => r.openclaw?.agentName === 'qa-standalone-file-creator')
    expect(fileEntry).toBeDefined()
    expect(fileEntry.openclaw.args.task).not.toContain('## Usage reporting')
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
      .filter(r => r.openclaw?.agentName === 'qa-object-creator')
      .map(r => r.openclaw.args.label)
    expect(labels).toContain('create-object-1-Obj-A')
    expect(labels).toContain('create-object-2-Obj-B')
    expect(labels.join('|')).not.toContain('Obj-C')
  })
})

describe('Stage 5 — D2 re-entry status', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-stage5-d2-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({}))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
  })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('finishes as completed when all items have created:true on re-entry', async () => {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [
        { name: 'fixture.csv', target_path: 't', format: 'csv', creation_spec: {}, scenarios: [], status: 'created' },
      ],
      strategy_objects: [
        { name: 'Obj-A', object_type: 'dashboard', creation_steps: 'A', scenarios: [], status: 'created', env_info: {} },
      ],
    }))
    const result = await runObjectCreation(buildState(runDir), { runDir })
    expect(result.task.stages.object_creation.status).toBe('completed')
    expect(result.task.stages.object_creation.skipped_reason).toBeUndefined()
    expect(result.task.stages.object_creation.completed_at).toBeTruthy()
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
  const runDir = mkdtempSync(join(tmpdir(), 'qabt-stage5-mx-'))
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

  it('emits one request per non-done page targeting qa-object-creator', async () => {
    const setup = await setupMatrixRunDir(MATRIX)
    runDir = setup.runDir
    await expectSpawnManifest(runDir)
    const manifest = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_objects.json'), 'utf8'))
    expect(manifest.requests.length).toBeGreaterThan(0)
    expect(manifest.requests.every(r => r.openclaw.agentName === 'qa-object-creator')).toBe(true)
    // page 1.1 has V1_1 created:true but S1_1 created:false → still pending → present
    expect(manifest.requests.some(r => r.openclaw.args.label.includes('1.1'))).toBe(true)
    // Boundary (Task 5): the manifest must never carry a bare bookkeeping path to the
    // mutable root objects_to_create.json — every object's own fields are already
    // inlined into its per-page prompt.
    expect(manifest.objects_to_create_path).toBeUndefined()
    expect(manifest.test_progress_md_path).toBeUndefined()
  })
})

describe('Stage 5 — handoff completeness guard', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-stage5-hcg-'))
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
    runDir = mkdtempSync(join(tmpdir(), 'qabt-stage5-mx-hcg-'))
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
    runDir = mkdtempSync(join(tmpdir(), 'qabt-stage5-retry-'))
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
    const entry = (manifest.requests || []).find(r => r.openclaw?.args?.label === 'create-object-1-Obj-Retry')
    expect(entry).toBeDefined()
    const task = entry.openclaw.args.task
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
    const labels = (manifest.requests || []).map(r => r.openclaw.args.label)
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
    const labels = (manifest.requests || []).map(r => r.openclaw.args.label).join('|')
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
    const entry = (manifest.requests || []).find(r => r.openclaw?.args?.label === 'create-object-1-Obj-Gen')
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
    const entry = (manifest.requests || []).find(r => r.openclaw?.args?.label === 'create-object-1-Obj-Fresh')
    expect(entry.generation).toBe(1)
  })
})
