// Task 7 (checklist 3, batch orchestration ergonomics, fix A5/A6) — tests for
// dispatchBatch({ runDir, ensureAuth }), the attempt-spending boundary. Fixture shapes
// mirror prepBatch.test.mjs's own `setup`/`setupNoProgress`/`setupV2` helpers (that file's
// own header comment establishes the precedent: module-local fixtures are reproduced
// across test files rather than exported from the module under test).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { computeBatchHash } from '../../lib/batch/preparedBatch.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { commitUnit } from '../../lib/unit-commit/atomicUnitCommit.mjs'
import { laneSessionNames } from '../../lib/browser-session/sessionName.mjs'
import { withDispatchAdvanceLock } from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { dispatchAuxiliaryWork } from '../../lib/execution-control/auxiliaryLifecycle.mjs'
import { auxiliaryProposalDigest } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { validateAuxiliaryWork } from '../../lib/execution-control/auxiliaryWork.mjs'

// Every subprocess below goes through spawnResilient rather than raw spawnSync.
//
// WHY. These suites failed only under load from CONCURRENT worktrees, never in
// isolation. The cause is not this repo: on a saturated host every external
// `exec` costs ~0.25s (measured under two concurrent full-suite runs), and a
// `bash run.sh <verb>` invocation execs several processes, so a spawn that takes
// 50ms idle can take seconds. spawnSync then returns `status: null` with EMPTY
// stderr, which reads as "the error message vanished" rather than "the host was
// busy". run.sh's prologue was cut from five execs to two, and spawnResilient
// covers the remaining tail by retrying ONLY when the child produced no exit
// status at all — a child that ran and exited non-zero is never retried, so a
// genuine failure can never be retried into a pass.
//
// BUDGETS. A retry multiplies the worst case, so every test's vitest budget is
// spawns x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS.
// lib/spawnTimeoutBudget.mjs enforces that arithmetic and fails the build when it
// does not hold; the explicit per-test timeouts below exist to satisfy it, not
// because the tests are slow.
const SPAWN_TIMEOUT_MS = 15000
// 2 x MAX_ATTEMPTS x NODE_TIMEOUT_MS + SETUP_HEADROOM_MS
const TWO_SPAWN_BUDGET_MS = 85000
// 3 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const THREE_SPAWN_BUDGET_MS = 90000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const RUN_SH = resolve(SCRIPT_DIR, '../../run.sh')

const COMPLETED_STAGES = ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']

// Two independent (no depends_on) pending scenarios, WITH test_progress.md.
function setup(runDir, runId = 'DB-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of COMPLETED_STAGES) t.stages[k].status = 'completed'
  t.scenarios = [
    { id: 'scenario-01', title: 'Alpha', priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0 },
    { id: 'scenario-02', title: 'Bravo', priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0 },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'test_progress.md'), `# Test Progress — ${runId}

## Scenarios

### scenario-01 — Alpha (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open A
2. [ ] Verify A

**Expected:** ok
**Notes:** none

### scenario-02 — Bravo (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open B
2. [ ] Verify B

**Expected:** ok
**Notes:** none
`)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

function writePreparedMarkManifest(runDir, requests) {
  const manifestPath = join(runDir, 'spawn_manifest_exec_batch.json')
  writeFileSync(manifestPath, JSON.stringify({ requests: requests.map((entry) => ({
    generation: entry.generation,
    dispatch: { agentName: 'qa-scenario-executor', args: { output_file: entry.output_path },
      env: { QA_BROWSER_UNIT_ID: entry.unit_id } },
  })) }))
  return manifestPath
}

function diagnosisAuxiliaryInput() {
  const proposed = { schema_version: 'qbt-auxiliary/v1', run_id: 'DB-NOPROG',
    subtype: 'diagnosis', scope: { environment_build: 'env@1', surface: 'library',
      capability_id: 'C' }, reset_epoch: 'initial', parent_planned_ids: ['A'],
    body: { oracle: { kind: 'inspect' } },
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {} }
  return { ...proposed, proposal_digest: auxiliaryProposalDigest(proposed) }
}
const registerDiagnosisAuxiliary = (runDir) => dispatchAuxiliaryWork(runDir, diagnosisAuxiliaryInput())

// Legacy-resume shape (no test_progress.md) — simpler to seed a terminal/committed unit
// into directly, mirrors prepBatch.test.mjs's setupNoProgress.
function setupNoProgress(runDir, runId = 'DB-NOPROG') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of COMPLETED_STAGES) t.stages[k].status = 'completed'
  t.scenarios = [
    { id: 'scenario-01', title: 'Alpha', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, steps: [{ action: 'Open A' }] },
    { id: 'scenario-02', title: 'Bravo', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, steps: [{ action: 'Open B' }] },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

// Three independent (no depends_on) pending scenarios, WITH test_progress.md — used to
// exercise a partial replay across 3 lanes (one already dispatched, two still pending).
function setupThree(runDir, runId = 'DB-3') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of COMPLETED_STAGES) t.stages[k].status = 'completed'
  t.scenarios = [
    { id: 'scenario-01', title: 'Alpha', priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0 },
    { id: 'scenario-02', title: 'Bravo', priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0 },
    { id: 'scenario-03', title: 'Charlie', priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0 },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'test_progress.md'), `# Test Progress — ${runId}

## Scenarios

### scenario-01 — Alpha (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open A
2. [ ] Verify A

**Expected:** ok
**Notes:** none

### scenario-02 — Bravo (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open B
2. [ ] Verify B

**Expected:** ok
**Notes:** none

### scenario-03 — Charlie (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open C
2. [ ] Verify C

**Expected:** ok
**Notes:** none
`)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

// A single pending scenario — used for the serial-fallback (one request) scenario.
function setupOne(runDir, runId = 'DB-ONE') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of COMPLETED_STAGES) t.stages[k].status = 'completed'
  t.scenarios = [
    { id: 'scenario-01', title: 'Alpha', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, steps: [{ action: 'Open A' }] },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

const U_LIB = 'scenario-01--Library-Dashboard--view'

function makeV2CoverageManifest(contentHash = 'fixture-manifest-hash-abc123') {
  return {
    coverage_contract_version: 2,
    content_hash: contentHash,
    source_scenarios: [{ id: 'scenario-01', title: 'Alpha', priority: 'P1' }],
    execution_units: [
      { id: U_LIB, source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [],
    dependencies: [],
  }
}

async function setupV2(runDir, runId = 'DB-V2') {
  const { initializeProgressStore } = await import('../../lib/progress-tracking/progressStore.mjs')
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeV2CoverageManifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  await initializeProgressStore(runDir, {})

  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of COMPLETED_STAGES) t.stages[k].status = 'completed'
  t.scenarios = []
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
}

const U_CHECK = 'scenario-01--Library-Report--authoring'

async function setupV2WithCheck(runDir, runId = 'DB-V2-CHECK') {
  const { initializeProgressStore } = await import('../../lib/progress-tracking/progressStore.mjs')
  const manifest = {
    coverage_contract_version: 2,
    content_hash: 'fixture-manifest-hash-check',
    source_scenarios: [{ id: 'scenario-01', title: 'Alpha', priority: 'P1' }],
    execution_units: [{
      id: U_CHECK, source_scenario_id: 'scenario-01', surface: 'Library-Report',
      mode: 'authoring', kind: 'browser', coverage_depth: 'master',
    }],
    checks: [{
      check_id: 'check-date', check_kind: 'acceptance', unit_id: U_CHECK,
      source_scenario_id: 'scenario-01',
      action: 'Open the group-header kebab ▸ **Move to** ▸ **New Page** for the group',
      expected: 'It is removed from the source and present at the destination',
      fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required',
    }],
    dependencies: [],
  }
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  await initializeProgressStore(runDir, {})

  const task = defaultTask(runId, '/plan.md', null, {})
  for (const stage of COMPLETED_STAGES) task.stages[stage].status = 'completed'
  task.scenarios = []
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy',
    probes: { c2Enabled: true, reason: 'test opt-in' },
  }))
}

function readEvents(runDir) {
  const p = join(runDir, 'events.jsonl')
  if (!existsSync(p)) return []
  return readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function startAndSpawnCounts(runDir) {
  const events = readEvents(runDir)
  return {
    starts: events.filter((e) => e.kind === 'scenario_start').length,
    spawns: events.filter((e) => e.kind === 'spawn').length,
  }
}

function authedLanes(pairs) {
  return {
    checked_at: Date.now(),
    mode: 'parallel',
    lanes: pairs.map(([lane, session, user, status]) => ({
      lane, session, user, status, final_origin: status === 'authed' ? 'https://tec.labs' : null,
      ...(status === 'authed' ? {} : { error: 'still on a login page after the auth attempt' }),
    })),
  }
}

// Env isolation — dispatchBatch merges process.env with loadDotenv(), so lane cleanup alone is
// not enough. Each test owns an empty dotenv root as well as its lane variables.
const ENV_KEYS = [
  'QA_SKILLS_MAIN_ROOT', 'QA_SKILLS_HOME', 'QA_BROWSER_LANES', 'QA_BROWSER_PARALLEL',
  ...[1, 2, 3, 4, 5].flatMap((k) => [`QA_LANE_${k}_USER`, `QA_LANE_${k}_PASS`]),
]
let savedEnv
let dotenvRoot

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  for (const k of ENV_KEYS) delete process.env[k]
  dotenvRoot = mkdtempSync(join(tmpdir(), 'dotenv-'))
  process.env.QA_SKILLS_MAIN_ROOT = dotenvRoot
  process.env.QA_SKILLS_HOME = dotenvRoot
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
  rmSync(dotenvRoot, { recursive: true, force: true })
})

describe('dispatchBatch — happy path', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'disp-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('books exactly one scenario_start+spawn per request and writes the launch manifest (parallel, lane auth invoked once)', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    await prepBatch({ runDir })

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))
    const result = await dispatchBatch({ runDir, ensureAuth })

    expect(result.dispatched.slice().sort()).toEqual(['scenario-01', 'scenario-02'])
    expect(result.already_dispatched).toEqual([])
    expect(ensureAuth).toHaveBeenCalledTimes(1)

    const counts = startAndSpawnCounts(runDir)
    expect(counts).toEqual({ starts: 2, spawns: 2 })

    expect(existsSync(result.manifest_path)).toBe(true)
    const manifest = JSON.parse(readFileSync(result.manifest_path, 'utf8'))
    expect(manifest.parallel).toBe(true)
    expect(manifest.requests).toHaveLength(2)
  })

  it('serial (QA_BROWSER_LANES=1): books one request, no lane auth call', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const { record } = await prepBatch({ runDir })
    const ensureAuth = vi.fn(async () => { throw new Error('must not be called in serial mode') })

    const result = await dispatchBatch({ runDir, ensureAuth })
    expect(result.dispatched).toEqual(['scenario-01'])
    expect(ensureAuth).not.toHaveBeenCalled()
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 1, spawns: 1 })
    const manifest = JSON.parse(readFileSync(result.manifest_path, 'utf8'))
    expect(manifest.parallel).toBeUndefined()
    expect(manifest.requests[0].dispatch.args.output_file).toBe(record.requests[0].output_path)
    expect(manifest.requests[0].dispatch.env.QA_BROWSER_PW_SESSION).not.toMatch(/-w\d+$/)
  })

  it('keeps the prepared owner exact and fences cleanup between auth and manifest handoff', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    const sessionOwnerDir = join(runDir, 'exact owner')
    const cleanup = vi.fn(async () => { throw new Error('prep must stay non-destructive') })
    const { record } = await prepBatch({ runDir, sessionOwnerDir, clearStagedScreenshots: cleanup })
    expect(cleanup).not.toHaveBeenCalled()
    expect(record.requests.every((request) => request.prompt.includes(`cd -- '${sessionOwnerDir}'`))).toBe(true)

    const order = []
    const ensureAuth = vi.fn(async (input) => {
      order.push('auth')
      expect(input.sessionOwnerDir).toBe(sessionOwnerDir)
      return authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']])
    })
    const clearStagedScreenshots = vi.fn(async ({ writeDir }) => {
      order.push(`clear:${writeDir}`)
      expect(existsSync(join(runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
      return { removed: 0, basenames: [] }
    })
    const markDispatched = vi.fn(async () => { order.push('dispatch') })
    const result = await dispatchBatch({
      runDir, sessionOwnerDir, ensureAuth, clearStagedScreenshots, markDispatched,
    })
    const manifest = JSON.parse(readFileSync(result.manifest_path, 'utf8'))
    expect(order).toEqual([
      'auth',
      `clear:${join(sessionOwnerDir, '.playwright-cli', 'scenario-01')}`,
      `clear:${join(sessionOwnerDir, '.playwright-cli', 'scenario-02')}`,
      'dispatch', 'dispatch',
    ])
    for (const request of manifest.requests) {
      const id = request.scenario_id
      expect(request.dispatch.env.QA_BROWSER_SCREENSHOT_DIR)
        .toBe(join(sessionOwnerDir, '.playwright-cli', id))
      expect(request.dispatch.args.task).toContain(join(sessionOwnerDir, '.playwright-cli', id))
    }
  })

  it('does not write or book the prepared batch when late cleanup fails', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const sessionOwnerDir = join(runDir, 'owner')
    await prepBatch({ runDir, sessionOwnerDir })
    const markDispatched = vi.fn()
    await expect(dispatchBatch({
      runDir, sessionOwnerDir, markDispatched,
      clearStagedScreenshots: async () => { throw new Error('visible cleanup error') },
    })).rejects.toThrow('visible cleanup error')
    expect(markDispatched).not.toHaveBeenCalled()
    expect(existsSync(join(runDir, 'spawn_manifest_exec_scenario-01.json'))).toBe(false)
  })
})

describe('dispatchBatch — v2 C2 prompt revalidation parity', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'd2-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('rebuilds a manifest-hydrated prepared prompt without false staleness', async () => {
    await setupV2WithCheck(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const { record } = await prepBatch({ runDir })
    expect(record.requests[0].prompt).toMatch(/Undo \/ redo/)
    expect(record.requests[0].prompt).toMatch(/Residual sweep/)

    await expect(dispatchBatch({ runDir })).resolves.toMatchObject({
      dispatched: [U_CHECK],
    })
  })
})

describe('dispatchBatch — idempotent: second call books zero more', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'idem-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('reports already_dispatched, books no further start/spawn, and never re-invokes lane auth', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    await prepBatch({ runDir })

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))
    const first = await dispatchBatch({ runDir, ensureAuth })
    expect(first.dispatched.slice().sort()).toEqual(['scenario-01', 'scenario-02'])
    const beforeEvents = readEvents(runDir)

    const second = await dispatchBatch({ runDir, ensureAuth })
    expect(second.dispatched).toEqual([])
    expect(second.already_dispatched.slice().sort()).toEqual(['scenario-01', 'scenario-02'])
    expect(second.manifest_path).toBeNull()

    const afterEvents = readEvents(runDir)
    expect(afterEvents.slice(0, beforeEvents.length)).toEqual(beforeEvents)
    expect(afterEvents.slice(beforeEvents.length).every((event) => event.kind === 'scheduler_wait')).toBe(true)
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 2, spawns: 2 })
    expect(ensureAuth).toHaveBeenCalledTimes(1) // not called again on the idempotent replay
  })
})

describe('dispatchBatch — staleness: tampered prompt body', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'tamp-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a prompt body that disagrees with its own stored prompt_sha256 → PREPARED_BATCH_STALE, zero events', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })

    const path = join(runDir, 'batches', 'prepared_batch.json')
    const record = JSON.parse(readFileSync(path, 'utf8'))
    record.requests[0].prompt = `${record.requests[0].prompt}\nTAMPERED`
    writeFileSync(path, JSON.stringify(record))

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })
})

describe('dispatchBatch — staleness: manifest content_hash mismatch', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'dman-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('coverage_execution_manifest.json drifting since prep → PREPARED_BATCH_STALE, zero events', async () => {
    await setupV2(runDir)
    await prepBatch({ runDir })

    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    writeFileSync(manifestPath, JSON.stringify({ ...manifest, content_hash: 'a-different-hash-entirely' }))

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })
})

describe('dispatchBatch — committed policy authority', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'dpol-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('rejects manifest drift before writing a launch manifest or booking ledger', async () => {
    await setupV2(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const authorityPath = join(runDir, 'coverage_execution_manifest.json')
    const authority = JSON.parse(readFileSync(authorityPath, 'utf8'))
    const manifestDigest = sha256Bytes(canonicalLeanJson(authority))
    const taskPath = join(runDir, 'task.json')
    const task = JSON.parse(readFileSync(taskPath, 'utf8'))
    writeFileSync(taskPath, JSON.stringify({ ...task,
      scenarios: [{ id: 'scenario-01', requires: [] }] }))
    await commitExecutionPolicy({ runDir,
      policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
        plan_digest: 'plan-1', manifest_digest: manifestDigest },
      bindings: { schema_version: 'qbt-prerequisite-bindings/v1',
        plan_digest: 'plan-1', manifest_digest: manifestDigest,
        bindings: [{ unit_id: U_LIB, requires: [] }] } })
    writeFileSync(taskPath, JSON.stringify(task))
    writeFileSync(authorityPath, JSON.stringify({ ...authority, authority_revision: 2 }))
    await prepBatch({ runDir })

    await expect(dispatchBatch({ runDir }))
      .rejects.toMatchObject({ code: 'POLICY_AUTHORITY_MISMATCH' })
    expect(existsSync(join(runDir, `spawn_manifest_exec_${U_LIB}.json`))).toBe(false)
    expect(existsSync(join(runDir, 'batches', 'booked_attempts.json'))).toBe(false)
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })

  it('rejects a registered auxiliary identity from planned batch selection', async () => {
    setupNoProgress(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const auxId = validateAuxiliaryWork(diagnosisAuxiliaryInput()).aux_id
    const authority = { coverage_contract_version: 3, plan_sha256: 'plan-1',
      units: [{ unit_id: 'A' }, { unit_id: auxId }] }
    const manifestDigest = sha256Bytes(canonicalLeanJson(authority))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(authority))
    await commitExecutionPolicy({ runDir,
      policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce',
        plan_digest: 'plan-1', manifest_digest: manifestDigest },
      bindings: { schema_version: 'qbt-prerequisite-bindings/v1',
        plan_digest: 'plan-1', manifest_digest: manifestDigest,
        bindings: [{ unit_id: 'A', requires: [] }, { unit_id: auxId, requires: [] }] } })
    const auxiliary = await registerDiagnosisAuxiliary(runDir)
    const taskPath = join(runDir, 'task.json')
    const task = JSON.parse(readFileSync(taskPath, 'utf8'))
    writeFileSync(taskPath, JSON.stringify({ ...task, scenarios: [{ id: auxiliary.aux_id,
      title: 'Auxiliary masquerade', priority: 'P1', status: 'pending', steps_total: 1,
      steps_pass: 0, steps: [{ action: 'Inspect' }] }] }))
    const { record } = await prepBatch({ runDir })
    expect(record.requests.map((request) => request.unit_id))
      .toEqual([auxiliary.aux_id])

    await expect(dispatchBatch({ runDir }))
      .rejects.toMatchObject({ code: 'POLICY_UNIT_KIND_MISMATCH' })
    expect(existsSync(join(runDir, `spawn_manifest_exec_${auxiliary.aux_id}.json`))).toBe(false)
    expect(existsSync(join(runDir, 'batches', 'booked_attempts.json'))).toBe(false)
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })
})

describe('dispatchBatch — unresolved policy preparation', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'dprep-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it.each(['observe', 'enforce'])(
    'rejects %s preparation before launch manifest or booking ledger writes', async (mode) => {
      setupOne(runDir, 'DB-RAW')
      process.env.QA_BROWSER_LANES = '1'
      const rawPlan = 'Raw plan with unresolved capability authority\n'
      const sourceDigest = sha256Bytes(rawPlan)
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), rawPlan)
      writeFileSync(join(runDir, 'context', 'execution_policy_preparation.json'), JSON.stringify({
        schema_version: 'qbt-execution-policy-preparation/v2', run_id: 'DB-RAW', mode,
        status: 'preparing', source_plan_sha256: sourceDigest,
      }))
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
        coverage_contract_version: 3, plan_sha256: sourceDigest,
        units: [{ unit_id: 'scenario-01' }],
      }))
      const { record } = await prepBatch({ runDir })
      expect(record.requests.map((request) => request.unit_id)).toEqual(['scenario-01'])

      await expect(dispatchBatch({ runDir }))
        .rejects.toMatchObject({ code: 'PREREQUISITE_BINDINGS_UNRESOLVED' })
      expect(existsSync(join(runDir, 'spawn_manifest_exec_scenario-01.json'))).toBe(false)
      expect(existsSync(join(runDir, 'batches', 'booked_attempts.json'))).toBe(false)
      expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
    },
  )
})

describe('dispatchBatch — staleness: output_path/scratch_dir attempt-correctness', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'path-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('output_path edited to a non-attempt-correct path → PREPARED_BATCH_STALE, zero events', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })

    const path = join(runDir, 'batches', 'prepared_batch.json')
    const record = JSON.parse(readFileSync(path, 'utf8'))
    record.requests[0].output_path = join(runDir, 'scenarios', 'scenario-01', 'wrong-result.json')
    writeFileSync(path, JSON.stringify(record))

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })

  it('scratch_dir removed from disk after prep → PREPARED_BATCH_STALE, zero events', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const { record } = await prepBatch({ runDir })
    rmSync(record.requests[0].scratch_dir, { recursive: true, force: true })

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })
})

describe('dispatchBatch — staleness: a request made ineligible after prep', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'inel-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('the ONLY request commits between prep and dispatch → PREPARED_BATCH_STALE, zero scenario_start/spawn', async () => {
    setupOne(runDir)
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })

    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1, generation: 1 })

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })

  it('partial-validity: one bad request among good → NOTHING dispatched (validate-all-then-book)', async () => {
    setupNoProgress(runDir)
    // Both scenarios selected into one prepared batch. Real per-lane accounts are required:
    // CRITICAL 1 narrows an incomplete lane-account set to a single-request serial fallback.
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-password-sentinel'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-password-sentinel'
    const { record } = await prepBatch({ runDir })
    expect(record.requests.map((r) => r.unit_id).sort()).toEqual(['scenario-01', 'scenario-02'])

    // scenario-01 commits between prep and dispatch; scenario-02 stays perfectly valid.
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1, generation: 1 })

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    // scenario-02 — otherwise dispatch-ready — must NOT have been booked either.
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })
})

describe('dispatchBatch — lane auth', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'lane-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a failed lane aborts the whole batch: LANE_AUTH_FAILED, zero events', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    await prepBatch({ runDir })

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'failed']]))
    await expect(dispatchBatch({ runDir, ensureAuth })).rejects.toMatchObject({ code: 'LANE_AUTH_FAILED' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
    expect(ensureAuth).toHaveBeenCalledTimes(1)
  })

  it('serial-fallback mode dispatches on its one lane without ever invoking lane auth', async () => {
    setupOne(runDir)
    process.env.QA_BROWSER_LANES = '2' // no QA_LANE_*_USER/PASS set -> serial-fallback
    const { record } = await prepBatch({ runDir })
    expect(record.lane_mode).toBe('serial-fallback')
    expect(record.requests).toHaveLength(1)

    const ensureAuth = vi.fn(async () => { throw new Error('must not be called in serial-fallback mode') })
    const result = await dispatchBatch({ runDir, ensureAuth })
    expect(result.dispatched).toEqual(['scenario-01'])
    expect(ensureAuth).not.toHaveBeenCalled()
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 1, spawns: 1 })
  })
})

describe('dispatchBatch — CRITICAL 1: stored lane is used verbatim, never recomputed from pending.length', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'lan2-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a partial replay dispatches each remaining unit on its ORIGINAL prep-time lane, not a freshly reassigned one (reviewer probe)', async () => {
    setupThree(runDir)
    process.env.QA_BROWSER_LANES = '3'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    process.env.QA_LANE_3_USER = 'carol'; process.env.QA_LANE_3_PASS = 'carol-pw'
    const { record } = await prepBatch({ runDir })
    const byUnit = Object.fromEntries(record.requests.map((r) => [r.unit_id, r]))

    // Sanity: prep really did assign 3 distinct lanes, one per scenario, in the deterministic
    // w1/w2/w3 order (no randomness anywhere in this pipeline).
    const [w1, w2, w3] = laneSessionNames(runDir, 3)
    expect(byUnit['scenario-01'].lane).toBe(w1)
    expect(byUnit['scenario-02'].lane).toBe(w2)
    expect(byUnit['scenario-03'].lane).toBe(w3)

    // Simulate a partial crash: scenario-01 (lane w1) already booked in an earlier round.
    writePreparedMarkManifest(runDir, record.requests)
    await markUnitDispatched({
      runDir, kind: 'scenario', unitId: 'scenario-01', subagent: 'qa-scenario-executor',
      manifestPath: join(runDir, 'spawn_manifest_exec_batch.json'), attempt: byUnit['scenario-01'].generation,
    })

    const ensureAuth = vi.fn(async () => authedLanes([[1, w1, 'alice', 'authed'], [2, w2, 'bob', 'authed'], [3, w3, 'carol', 'authed']]))
    const result = await dispatchBatch({ runDir, ensureAuth })

    expect(result.dispatched.slice().sort()).toEqual(['scenario-02', 'scenario-03'])
    expect(result.already_dispatched).toEqual(['scenario-01'])

    const manifest = JSON.parse(readFileSync(result.manifest_path, 'utf8'))
    const s2 = manifest.requests.find((r) => r.scenario_id === 'scenario-02')
    const s3 = manifest.requests.find((r) => r.scenario_id === 'scenario-03')
    // The bug under 928312ce: pending.length shrinks to 2, so effectiveLanes recomputes to
    // laneSessionNames(runDir, 2) = [w1, w2] and round-robins scenario-02 -> w1 (colliding
    // with the already-dispatched scenario-01) and scenario-03 -> w2. The fix: each keeps
    // its OWN prep-time lane, verbatim.
    expect(s2.lane_session).toBe(w2)
    expect(s3.lane_session).toBe(w3)
    expect(s2.dispatch.env.QA_BROWSER_PW_SESSION).toBe(w2)
    expect(s3.dispatch.env.QA_BROWSER_PW_SESSION).toBe(w3)

    // The lane is also named INSIDE the prompt now, as a literal — under the `claude` runtime
    // `openclaw.env` reaches nothing, so the env assertions above only cover the orchestrator's
    // own bookkeeping. Two things ride on this and neither is visible in the env: the unit binds
    // playwright-cli to the lane it was authenticated on, and the rebuilt prompt still hashes to
    // prep's frozen `prompt_sha256` — a rebuild on a re-round-robined lane would now trip
    // `prompt drifted` on a batch where nothing drifted.
    expect(s2.dispatch.args.task).toContain(`export PLAYWRIGHT_CLI_SESSION="${w2}"`)
    expect(s3.dispatch.args.task).toContain(`export PLAYWRIGHT_CLI_SESSION="${w3}"`)
    expect(s2.dispatch.args.task).not.toContain(w1)
    expect(s2.dispatch.args.task).not.toMatch(/QA_BROWSER_PW_SESSION/)
  })
})

describe('dispatchBatch — CRITICAL 1 defense-in-depth: stored-lane internal consistency', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'lan1-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('two currently-pending requests sharing the same stored lane -> PREPARED_BATCH_STALE, zero events', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    await prepBatch({ runDir })

    const path = join(runDir, 'batches', 'prepared_batch.json')
    const record = JSON.parse(readFileSync(path, 'utf8'))
    record.requests[1].lane = record.requests[0].lane // force a duplicate concurrent-slot lane
    record.batch_hash = computeBatchHash(record) // keep the record's own tamper-hash consistent
    writeFileSync(path, JSON.stringify(record))

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))
    await expect(dispatchBatch({ runDir, ensureAuth })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })

  it('a stored lane that is not a valid session for this laneCount -> PREPARED_BATCH_STALE, zero events', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    await prepBatch({ runDir })

    const path = join(runDir, 'batches', 'prepared_batch.json')
    const record = JSON.parse(readFileSync(path, 'utf8'))
    record.requests[0].lane = 'not-a-real-lane-session'
    record.batch_hash = computeBatchHash(record)
    writeFileSync(path, JSON.stringify(record))

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })

  it('a parallel-mode pending request with a null stored lane -> PREPARED_BATCH_STALE, zero events (rejected, not skipped)', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    await prepBatch({ runDir })

    const path = join(runDir, 'batches', 'prepared_batch.json')
    const record = JSON.parse(readFileSync(path, 'utf8'))
    record.requests[0].lane = null // a nulled lane must be rejected, never silently skipped
    record.batch_hash = computeBatchHash(record)
    writeFileSync(path, JSON.stringify(record))

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))
    await expect(dispatchBatch({ runDir, ensureAuth })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })
})

describe('dispatchBatch — CRITICAL 2: manifest is written BEFORE booking (reversible-part-first)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'mani-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('the launch manifest already exists on disk at the moment the FIRST scenario_start is booked', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })

    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    let manifestExistedAtFirstBooking = null
    const markDispatched = vi.fn(async (args) => {
      if (manifestExistedAtFirstBooking === null) manifestExistedAtFirstBooking = existsSync(manifestPath)
      return markUnitDispatched(args)
    })

    const result = await dispatchBatch({ runDir, markDispatched })

    expect(markDispatched).toHaveBeenCalled()
    expect(markDispatched.mock.calls[0][0].outputPath).toBe(
      JSON.parse(readFileSync(join(runDir, 'batches', 'prepared_batch.json'), 'utf8')).requests[0].output_path,
    )
    expect(manifestExistedAtFirstBooking).toBe(true)
    expect(result.dispatched).toEqual(['scenario-01'])
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 1, spawns: 1 })
  })

  it('a crash AFTER the manifest write but BEFORE booking spends zero attempts, and a re-run books normally', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })

    // Simulate the exact crash window this fix protects: the manifest is already on disk
    // (as dispatchBatch itself would leave it), but nothing has been booked yet.
    const manifestPath = join(runDir, 'spawn_manifest_exec_scenario-01.json')
    writeFileSync(manifestPath, JSON.stringify({ requests: [] }))
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })

    const result = await dispatchBatch({ runDir })
    expect(result.dispatched).toEqual(['scenario-01'])
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 1, spawns: 1 })
  })
})

describe('dispatchBatch — lane-auth scope: only the lanes THIS round is pending on are authenticated', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'dlan-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a partial replay auths only the pending units\' lanes, not the full configured laneCount', async () => {
    setupThree(runDir)
    process.env.QA_BROWSER_LANES = '3'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    process.env.QA_LANE_3_USER = 'carol'; process.env.QA_LANE_3_PASS = 'carol-pw'
    const { record } = await prepBatch({ runDir })
    const byUnit = Object.fromEntries(record.requests.map((r) => [r.unit_id, r]))

    // scenario-01 (lane 1) already dispatched in an earlier round; scenario-02/03 (lanes 2/3)
    // remain pending.
    writePreparedMarkManifest(runDir, record.requests)
    await markUnitDispatched({
      runDir, kind: 'scenario', unitId: 'scenario-01', subagent: 'qa-scenario-executor',
      manifestPath: join(runDir, 'spawn_manifest_exec_batch.json'), attempt: byUnit['scenario-01'].generation,
    })

    const [w1, w2, w3] = laneSessionNames(runDir, 3)
    const ensureAuth = vi.fn(async () => authedLanes([[1, w1, 'alice', 'authed'], [2, w2, 'bob', 'authed'], [3, w3, 'carol', 'authed']]))
    await dispatchBatch({ runDir, ensureAuth })

    expect(ensureAuth).toHaveBeenCalledTimes(1)
    const calledWith = ensureAuth.mock.calls[0][0]
    expect(calledWith.onlyLanes.slice().sort()).toEqual([2, 3]) // lane 1 (already dispatched) excluded
  })
})

// CRITICAL 1 (execution-verified review finding): assertLanesAuthedIfParallel short-circuits
// on `record.lane_mode !== 'parallel'`, justifying itself with "resolveLaneAccounts already
// forced that fallback loud at prep time" — it did not; formatLaneFallbackWarning's only
// caller was inside the very function being skipped. So a multi-request serial-fallback
// batch booked N concurrent attempts, each logging in as the ONE shared default account,
// with zero warnings anywhere. Prep now narrows a fallback to one request; dispatch refuses
// a wider one outright (defense-in-depth against a hand-edited or pre-fix record) and always
// prints the fallback warning itself.
describe('dispatchBatch — CRITICAL 1: a serial-fallback batch can never fan out', () => {
  let runDir
  let warnSpy
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'fall-'))
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    warnSpy.mockRestore()
    rmSync(runDir, { recursive: true, force: true })
  })

  const warnings = () => warnSpy.mock.calls.map((args) => args.join(' ')).join('\n')

  it('a multi-request serial-fallback record is refused before any attempt is spent', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-password-sentinel'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-password-sentinel'
    await prepBatch({ runDir })

    // Downgrade an otherwise-valid 2-request record to serial-fallback, the exact shape the
    // pre-fix prep-batch emitted whenever lane accounts were incomplete or duplicated.
    const path = join(runDir, 'batches', 'prepared_batch.json')
    const record = JSON.parse(readFileSync(path, 'utf8'))
    record.lane_mode = 'serial-fallback'
    record.batch_hash = computeBatchHash(record)
    writeFileSync(path, JSON.stringify(record))

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))
    await expect(dispatchBatch({ runDir, ensureAuth })).rejects.toMatchObject({ code: 'SERIAL_FALLBACK_FANOUT' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
    expect(ensureAuth).not.toHaveBeenCalled()
  })

  it('a single-request serial-fallback batch dispatches, and dispatch itself prints the fallback warning', async () => {
    setupOne(runDir)
    process.env.QA_BROWSER_LANES = '2' // no QA_LANE_*_USER/PASS -> serial-fallback
    const { record } = await prepBatch({ runDir })
    expect(record.lane_mode).toBe('serial-fallback')
    warnSpy.mockClear()

    const ensureAuth = vi.fn(async () => { throw new Error('must not be called in serial-fallback mode') })
    const result = await dispatchBatch({ runDir, ensureAuth })
    expect(result.dispatched).toEqual(['scenario-01'])
    expect(ensureAuth).not.toHaveBeenCalled()
    expect(warnings()).toMatch(/\[LANE-ACCOUNTS\]/)
  })
})

// IMPORTANT 3 (execution-verified review finding): the launch manifest is written before the
// booking loop, which is the right crash-safety ordering for a crash BEFORE the first
// booking — but a crash BETWEEN bookings leaves unit 1 booked, and the RETRY overwrites the
// manifest with the narrower still-pending set. Unit 1 then has a spent attempt and no
// launch request anywhere on disk, reporting only as `already_dispatched` — indistinguishable
// from "spawned and running", because markUnitDispatched writes scenario_start AND spawn
// before anything is actually spawned. markUnitDispatched is not crash-free: it mkdirs,
// reads JSON, and calls countFindings(strategy_test_run_dir), whose findingsTracker rethrows
// every non-ENOENT error (ESTALE/EIO on a wedged NFS dir is a documented failure mode here).
describe('dispatchBatch — IMPORTANT 3: a crash BETWEEN bookings never orphans a booked attempt', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'orph-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('the booked-but-unlaunched unit keeps its launch request on disk and is reported distinctly', async () => {
    setupThree(runDir)
    process.env.QA_BROWSER_LANES = '3'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-password-sentinel'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-password-sentinel'
    process.env.QA_LANE_3_USER = 'carol'; process.env.QA_LANE_3_PASS = 'carol-password-sentinel'
    await prepBatch({ runDir })

    const [w1, w2, w3] = laneSessionNames(runDir, 3)
    const ensureAuth = vi.fn(async () => authedLanes([[1, w1, 'alice', 'authed'], [2, w2, 'bob', 'authed'], [3, w3, 'carol', 'authed']]))

    // Crash on the SECOND booking — scenario-01 is booked, scenario-02/03 are not.
    let bookings = 0
    const flaky = vi.fn(async (args) => {
      bookings += 1
      if (bookings === 2) {
        const err = new Error('ESTALE: stale NFS file handle')
        err.code = 'ESTALE'
        throw err
      }
      return markUnitDispatched(args)
    })
    await expect(dispatchBatch({ runDir, ensureAuth, markDispatched: flaky })).rejects.toMatchObject({ code: 'ESTALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 1, spawns: 1 })

    // The retry narrows `pending` to scenario-02/03 and rewrites the manifest with only
    // those two — scenario-01's prompt would be gone from every artifact on disk.
    const replay = await dispatchBatch({ runDir, ensureAuth })
    expect(replay.dispatched.slice().sort()).toEqual(['scenario-02', 'scenario-03'])
    expect(replay.already_dispatched).toEqual(['scenario-01'])
    expect(replay.booked_not_launched).toEqual(['scenario-01'])

    const ledger = JSON.parse(readFileSync(join(runDir, 'batches', 'booked_attempts.json'), 'utf8'))
    const orphan = ledger.entries.find((e) => e.unit_id === 'scenario-01')
    expect(orphan.generation).toBe(1)
    expect(orphan.lane).toBe(w1)
    expect(orphan.launch_request.dispatch.args.task.length).toBeGreaterThan(0)
    expect(orphan.launch_request.dispatch.env.QA_BROWSER_PW_SESSION).toBe(w1)
  })

  it('a clean full dispatch reports nothing booked-but-unlaunched', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-password-sentinel'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-password-sentinel'
    await prepBatch({ runDir })

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))
    const result = await dispatchBatch({ runDir, ensureAuth })
    expect(result.booked_not_launched).toEqual([])
  })
})

describe('dispatchBatch — external authentication boundary', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ab-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('releases the dispatch lock while lane authentication is suspended', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-password-sentinel'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-password-sentinel'
    await prepBatch({ runDir })
    let enteredAuth
    let releaseAuth
    const entered = new Promise((resolve) => { enteredAuth = resolve })
    const release = new Promise((resolve) => { releaseAuth = resolve })
    const ensureAuth = async () => {
      enteredAuth()
      await release
      return authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']])
    }
    const dispatching = dispatchBatch({ runDir, ensureAuth })
    await entered
    const competing = withDispatchAdvanceLock(runDir, async () => true)
    const enteredBeforeRelease = await Promise.race([
      competing, new Promise((resolve) => setTimeout(() => resolve(false), 50)),
    ])
    releaseAuth()
    await dispatching
    expect(enteredBeforeRelease).toBe(true)
  })
})

// Resume/prep admission owns finished current-generation outputs. If a prepared record was
// removed after workers finished, the next prep commits those outputs before selection, so
// dispatch sees an empty batch and cannot spend another attempt.
describe('dispatchBatch — resume admission harvests finished current-generation attempts', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'unco-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('admits finished outputs before booking and returns an empty dispatch', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-password-sentinel'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-password-sentinel'
    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))

    const { record } = await prepBatch({ runDir })
    await dispatchBatch({ runDir, ensureAuth })

    // Both units finish, and nothing is committed.
    for (const r of record.requests) {
      writeFileSync(r.output_path, JSON.stringify({
        scenario_id: r.unit_id, status: 'pass', steps_total: 2, steps_pass: 2,
      }))
    }
    // Simulate an interrupted operator flow in which the prepared record is absent on resume.
    rmSync(join(runDir, 'batches', 'prepared_batch.json'), { force: true })
    const { record: reprepped } = await prepBatch({ runDir })
    expect(reprepped.requests).toEqual([])

    await expect(dispatchBatch({ runDir, ensureAuth })).resolves.toMatchObject({
      manifest_path: null, dispatched: [], already_dispatched: [],
    })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 2, spawns: 2 }) // still only round 1
    expect(readEvents(runDir).filter((event) => event.kind === 'scenario_end')).toHaveLength(2)
  })
})

describe('dispatchBatch — no prepared batch', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'nopr-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('throws NO_PREPARED_BATCH before touching events.jsonl', async () => {
    setup(runDir)
    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'NO_PREPARED_BATCH' })
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})

// IMPORTANT 4 (execution-verified review finding) — the dispatch half of the same divergence
// prepBatch.test.mjs pins: `resolveLaneCount(process.env)` vs credentials from
// mergeConfig(process.env, loadDotenv()), while run.sh's batch verbs exit before sourcing the
// parsed env exports so `.env` never reaches process.env. Proven with a real `.env` in a
// non-repo cwd (lib/env.mjs's loadDotenv falls back to process.cwd() when git cannot answer),
// so no mocking is involved anywhere.
describe('dispatch-batch — IMPORTANT 4: the same merged env as prep-batch and ensure-lanes-authed', () => {
  let runDir
  let envHome
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'dote-'))
    envHome = mkdtempSync(join(tmpdir(), 'home-'))
  })
  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    rmSync(envHome, { recursive: true, force: true })
  })

  // These two spawns share a HOISTED options object, which the gate could not
  // follow when this budget was set by hand. It resolves the object now, so the
  // number below is enforced rather than merely asserted.
  it('a .env asking for serial dispatches exactly one unit, with no lane auth and no staleness', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    setup(runDir)
    writeFileSync(join(envHome, '.env'), 'QA_BROWSER_PARALLEL=false\nQA_BROWSER_LANES=1\n')
    const childEnv = { ...process.env, RUN_ID: 'DB-DOTENV' }
    delete childEnv.QA_BROWSER_LANES
    delete childEnv.QA_BROWSER_PARALLEL
    childEnv.QA_SKILLS_MAIN_ROOT = envHome
    childEnv.QA_SKILLS_HOME = envHome
    const opts = { cwd: envHome, env: childEnv, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }

    const prep = spawnResilient(process.execPath, [RUNSTAGE, 'prep-batch', runDir], opts)
    expect(prep.status).toBe(0)
    expect(JSON.parse(prep.stdout).lane_mode).toBe('serial')

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'dispatch-batch', runDir], opts)
    expect(r.stderr).not.toMatch(/PREPARED_BATCH_STALE/)
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout).dispatched).toEqual(['scenario-01'])
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 1, spawns: 1 })
  })
})

describe('runStage.mjs dispatch-batch <runDir> (subprocess CLI wiring)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('forwards a conflicting --session-owner-dir and fails closed against the prepared owner', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    setup(runDir)
    const pinnedOwner = join(runDir, 'pinned-owner')
    const conflictingOwner = join(runDir, 'other-owner')
    mkdirSync(pinnedOwner)
    mkdirSync(conflictingOwner)
    const env = { ...process.env, RUN_ID: 'DB-OWNER', QA_BROWSER_LANES: '1' }
    expect(spawnResilient(process.execPath, [
      RUNSTAGE, 'prep-batch', runDir, '--session-owner-dir', pinnedOwner,
    ], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }).status).toBe(0)

    const r = spawnResilient(process.execPath, [
      RUNSTAGE, 'dispatch-batch', runDir, '--session-owner-dir', conflictingOwner,
    ], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/SESSION_OWNER_CONFLICT/)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('exits 0, books events, and prints dispatched/already_dispatched WITHOUT any prompt body', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    setup(runDir)
    const env = { ...process.env, RUN_ID: 'DB-CLI', QA_BROWSER_LANES: '1' }
    const prep = spawnResilient(process.execPath, [RUNSTAGE, 'prep-batch', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(prep.status).toBe(0)

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'dispatch-batch', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    const printed = JSON.parse(r.stdout)
    expect(printed.dispatched).toEqual(['scenario-01'])
    expect(printed.already_dispatched).toEqual([])
    expect(r.stdout).not.toContain('playwright-cli')

    const events = readEvents(runDir)
    expect(events.filter((e) => e.kind === 'scenario_start')).toHaveLength(1)
  })

  it('exits nonzero with NO_PREPARED_BATCH when prep-batch never ran', { timeout: 45000 }, () => {
    setup(runDir)
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'dispatch-batch', runDir], {
      env: { ...process.env, RUN_ID: 'DB-CLI2' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/NO_PREPARED_BATCH/)
  })

  it('exits 1 with a usage message when runDir is omitted', { timeout: 45000 }, () => {
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'dispatch-batch'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Usage: runStage\.mjs/)
  })
})

describe('run.sh dispatch-batch dispatch (bash)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'runs-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('dispatches to the node CLI and books events', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    setup(runDir)
    const env = { ...process.env, QA_BROWSER_LANES: '1' }
    const prep = spawnResilient('bash', [RUN_SH, 'prep-batch', runDir], { env, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(prep.status).toBe(0)
    const r = spawnResilient('bash', [RUN_SH, 'dispatch-batch', runDir], { env, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(true)
  })

  it('requires a runDir argument', () => {
    const r = spawnResilient('bash', [RUN_SH, 'dispatch-batch'], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/requires a runDir/)
  })

  it('errors on a nonexistent runDir rather than creating one', () => {
    const ghostDir = join(tmpdir(), `dispatch-batch-ghost-${Date.now()}`)
    const r = spawnResilient('bash', [RUN_SH, 'dispatch-batch', ghostDir], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/No run found/)
    expect(existsSync(ghostDir)).toBe(false)
  })

  it('takes no options — an extra positional argument is a usage error, never reaching the node CLI', () => {
    setup(runDir)
    const r = spawnResilient('bash', [RUN_SH, 'dispatch-batch', runDir, '--force'], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/takes no options/)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})
