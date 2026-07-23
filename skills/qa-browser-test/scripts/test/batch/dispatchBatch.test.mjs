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
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../../lib/run-context/workflowState.mjs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'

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

// Env isolation — dispatchBatch reads QA_BROWSER_LANES/QA_BROWSER_PARALLEL/QA_LANE_<k>_USER/
// PASS straight from process.env (mirrors prepBatch.test.mjs's own isolation).
const ENV_KEYS = [
  'QA_BROWSER_LANES', 'QA_BROWSER_PARALLEL',
  ...[1, 2, 3, 4, 5].flatMap((k) => [`QA_LANE_${k}_USER`, `QA_LANE_${k}_PASS`]),
]
let savedEnv

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  for (const k of ENV_KEYS) delete process.env[k]
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
})

describe('dispatchBatch — happy path', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-')) })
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
    await prepBatch({ runDir })
    const ensureAuth = vi.fn(async () => { throw new Error('must not be called in serial mode') })

    const result = await dispatchBatch({ runDir, ensureAuth })
    expect(result.dispatched).toEqual(['scenario-01'])
    expect(ensureAuth).not.toHaveBeenCalled()
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 1, spawns: 1 })
  })
})

describe('dispatchBatch — idempotent: second call books zero more', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-idem-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('reports already_dispatched, appends no new events, and never re-invokes lane auth', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'alice'; process.env.QA_LANE_1_PASS = 'alice-pw'
    process.env.QA_LANE_2_USER = 'bob'; process.env.QA_LANE_2_PASS = 'bob-pw'
    await prepBatch({ runDir })

    const ensureAuth = vi.fn(async () => authedLanes([[1, 's1', 'alice', 'authed'], [2, 's2', 'bob', 'authed']]))
    const first = await dispatchBatch({ runDir, ensureAuth })
    expect(first.dispatched.slice().sort()).toEqual(['scenario-01', 'scenario-02'])
    const before = readFileSync(join(runDir, 'events.jsonl'), 'utf8')

    const second = await dispatchBatch({ runDir, ensureAuth })
    expect(second.dispatched).toEqual([])
    expect(second.already_dispatched.slice().sort()).toEqual(['scenario-01', 'scenario-02'])
    expect(second.manifest_path).toBeNull()

    const after = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(after).toBe(before)
    expect(ensureAuth).toHaveBeenCalledTimes(1) // not called again on the idempotent replay
  })
})

describe('dispatchBatch — staleness: tampered prompt body', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-tamper-')) })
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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-manifesthash-')) })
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

describe('dispatchBatch — staleness: output_path/scratch_dir attempt-correctness', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-paths-')) })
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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-ineligible-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('the ONLY request commits between prep and dispatch → PREPARED_BATCH_STALE, zero scenario_start/spawn', async () => {
    setupOne(runDir)
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })

    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })

  it('partial-validity: one bad request among good → NOTHING dispatched (validate-all-then-book)', async () => {
    setupNoProgress(runDir)
    process.env.QA_BROWSER_LANES = '2' // both scenarios selected into one prepared batch
    const { record } = await prepBatch({ runDir })
    expect(record.requests.map((r) => r.unit_id).sort()).toEqual(['scenario-01', 'scenario-02'])

    // scenario-01 commits between prep and dispatch; scenario-02 stays perfectly valid.
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))

    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'PREPARED_BATCH_STALE' })
    // scenario-02 — otherwise dispatch-ready — must NOT have been booked either.
    expect(startAndSpawnCounts(runDir)).toEqual({ starts: 0, spawns: 0 })
  })
})

describe('dispatchBatch — lane auth', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-laneauth-')) })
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

describe('dispatchBatch — no prepared batch', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-noprep-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('throws NO_PREPARED_BATCH before touching events.jsonl', async () => {
    setup(runDir)
    await expect(dispatchBatch({ runDir })).rejects.toMatchObject({ code: 'NO_PREPARED_BATCH' })
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})

describe('runStage.mjs dispatch-batch <runDir> (subprocess CLI wiring)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('exits 0, books events, and prints dispatched/already_dispatched WITHOUT any prompt body', () => {
    setup(runDir)
    const env = { ...process.env, RUN_ID: 'DB-CLI', QA_BROWSER_LANES: '1' }
    const prep = spawnSync(process.execPath, [RUNSTAGE, 'prep-batch', runDir], { env, encoding: 'utf8', timeout: 15000 })
    expect(prep.status).toBe(0)

    const r = spawnSync(process.execPath, [RUNSTAGE, 'dispatch-batch', runDir], { env, encoding: 'utf8', timeout: 15000 })
    expect(r.status).toBe(0)
    const printed = JSON.parse(r.stdout)
    expect(printed.dispatched).toEqual(['scenario-01'])
    expect(printed.already_dispatched).toEqual([])
    expect(r.stdout).not.toContain('playwright-cli')

    const events = readEvents(runDir)
    expect(events.filter((e) => e.kind === 'scenario_start')).toHaveLength(1)
  })

  it('exits nonzero with NO_PREPARED_BATCH when prep-batch never ran', () => {
    setup(runDir)
    const r = spawnSync(process.execPath, [RUNSTAGE, 'dispatch-batch', runDir], {
      env: { ...process.env, RUN_ID: 'DB-CLI2' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/NO_PREPARED_BATCH/)
  })

  it('exits 1 with a usage message when runDir is omitted', () => {
    const r = spawnSync(process.execPath, [RUNSTAGE, 'dispatch-batch'], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Usage: runStage\.mjs/)
  })
})

describe('run.sh dispatch-batch dispatch (bash)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-dispatch-runsh-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('dispatches to the node CLI and books events', () => {
    setup(runDir)
    const env = { ...process.env, QA_BROWSER_LANES: '1' }
    const prep = spawnSync('bash', [RUN_SH, 'prep-batch', runDir], { env, encoding: 'utf8', timeout: 15000 })
    expect(prep.status).toBe(0)
    const r = spawnSync('bash', [RUN_SH, 'dispatch-batch', runDir], { env, encoding: 'utf8', timeout: 15000 })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(true)
  })

  it('requires a runDir argument', () => {
    const r = spawnSync('bash', [RUN_SH, 'dispatch-batch'], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/requires a runDir/)
  })

  it('errors on a nonexistent runDir rather than creating one', () => {
    const ghostDir = join(tmpdir(), `dispatch-batch-ghost-${Date.now()}`)
    const r = spawnSync('bash', [RUN_SH, 'dispatch-batch', ghostDir], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/No run found/)
    expect(existsSync(ghostDir)).toBe(false)
  })

  it('takes no options — an extra positional argument is a usage error, never reaching the node CLI', () => {
    setup(runDir)
    const r = spawnSync('bash', [RUN_SH, 'dispatch-batch', runDir, '--force'], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/takes no options/)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})
