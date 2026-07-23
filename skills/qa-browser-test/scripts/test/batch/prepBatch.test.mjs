// Task 6 (checklist 3, batch orchestration ergonomics, fix A5/A8) — I/O tests for
// prepBatch({ runDir }). Fixture shape mirrors runStageExecutionParallel.test.mjs's
// `setup`/`setupN` (two independent pending scenarios; no depends_on so a batch can pick
// both) — that file's helpers are module-local (not exported), so the same shapes are
// reproduced here rather than re-derived from scratch.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../../lib/run-context/workflowState.mjs'
import { attemptScratchDir } from '../../lib/unit-commit/unitContainer.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { validatePreparedBatch } from '../../lib/batch/preparedBatch.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const RUN_SH = resolve(SCRIPT_DIR, '../../run.sh')

const TEST_PROGRESS = `# Test Progress — PB-1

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
`

// Two independent (no depends_on) pending scenarios, WITH test_progress.md — mirrors
// runStageExecutionParallel.test.mjs's `setup`.
function setup(runDir, runId = 'PB-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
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
  writeFileSync(join(runDir, 'test_progress.md'), TEST_PROGRESS)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

// Legacy-resume shape (no test_progress.md — task.scenarios carries everything directly),
// mirroring runStageExecutionParallel.test.mjs's `setupMixedDependsOn`. Simpler to seed a
// terminal/committed unit into directly.
function setupNoProgress(runDir, runId = 'PB-NOPROG') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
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

const U_LIB = 'scenario-01--Library-Dashboard--view'

function makeV2CoverageManifest() {
  return {
    coverage_contract_version: 2,
    content_hash: 'fixture-manifest-hash-abc123',
    source_scenarios: [{ id: 'scenario-01', title: 'Alpha', priority: 'P1' }],
    execution_units: [
      { id: U_LIB, source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [],
    dependencies: [],
  }
}

async function setupV2(runDir, runId = 'PB-V2') {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeV2CoverageManifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  await initializeProgressStore(runDir, {})

  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = []
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
}

// Finding 2 (reconcile parity) fixture — a v2 unit that carries one real check (unlike
// setupV2's checks:[]) so its scaffold-seeded `**Checks:**` line ("- [ ] `check-id` ...")
// is an observable target for reconcileProgress's updateCheckBoxById. Same shape as
// atomicUnitCommitCheckCli.smoke.test.mjs's makeRunDir fixture manifest.
const U_CHECK = 'scenario-01--Library-Report--authoring'

function makeV2CheckManifest() {
  return {
    coverage_contract_version: 2,
    content_hash: 'fixture-manifest-hash-check',
    source_scenarios: [{ id: 'scenario-01', title: 'Alpha', priority: 'P1' }],
    execution_units: [
      { id: U_CHECK, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'check-date', unit_id: U_CHECK, source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
    ],
    dependencies: [],
  }
}

async function setupV2WithCheck(runDir, runId = 'PB-V2-CHECK') {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeV2CheckManifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  await initializeProgressStore(runDir, {})

  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = []
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
}

// Env isolation: prepBatch reads QA_BROWSER_LANES/QA_BROWSER_PARALLEL/QA_LANE_<k>_USER/PASS
// straight from process.env (in-process, no subprocess) — save/restore around each test so
// no test leaks lane config into the next, and so an ambient .env (loaded via lib/env.mjs's
// loadDotenv inside prepBatch) never makes a test's lane_mode assertion flaky. QA_LANE_<k>_*
// (k=1..5, MAX_LANES) are explicitly cleared for every test; a test that wants them sets its
// own.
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

describe('prepBatch — prepared_batch.json shape', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes a canonical, self-validating record at <runDir>/batches/prepared_batch.json', async () => {
    setup(runDir)
    const { record, path } = await prepBatch({ runDir })
    expect(path).toBe(join(runDir, 'batches', 'prepared_batch.json'))
    expect(existsSync(path)).toBe(true)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(record)
    expect(record.layout_version).toBe(1)
    expect(record.manifest_content_hash).toBeNull() // v1 run, no frozen manifest
    expect(typeof record.lane_mode).toBe('string')
    expect(record.batch_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(() => validatePreparedBatch(record)).not.toThrow()
  })

  it('includes one request per eligible unit, ordered by testable-unit order, each with the full request shape', async () => {
    setup(runDir)
    const { record } = await prepBatch({ runDir })
    expect(record.requests.map((r) => r.unit_id)).toEqual(['scenario-01', 'scenario-02'])
    for (const r of record.requests) {
      expect(r.generation).toBe(1)
      expect(typeof r.prompt).toBe('string')
      expect(r.prompt.length).toBeGreaterThan(0)
      expect(r.prompt_sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(r.output_path).toMatch(new RegExp(`scenarios/${r.unit_id}`))
      expect(r.scratch_dir).toBe(attemptScratchDir(runDir, 'scenario', r.unit_id, 1))
    }
  })

  it('forces lane_mode "serial" and a null per-request lane when QA_BROWSER_LANES=1', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const { record } = await prepBatch({ runDir })
    expect(record.lane_mode).toBe('serial')
    expect(record.requests).toHaveLength(1)
    expect(record.requests[0].lane).toBeNull()
  })

  it('reports lane_mode "serial-fallback" (never silently "parallel") when lane accounts are missing', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    const { record } = await prepBatch({ runDir })
    expect(record.lane_mode).toBe('serial-fallback')
    // Per-request lane assignment is unaffected — it is real dispatch scheduling
    // (buildExecutionRequests/laneScheduler), never gated by the informational lane_mode.
    expect(record.requests).toHaveLength(2)
    expect(record.requests.every((r) => typeof r.lane === 'string')).toBe(true)
  })

  it('reports lane_mode "parallel" once every lane has its own distinct account', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'user-one'
    process.env.QA_LANE_1_PASS = 'pw-one'
    process.env.QA_LANE_2_USER = 'user-two'
    process.env.QA_LANE_2_PASS = 'pw-two'
    const { record } = await prepBatch({ runDir })
    expect(record.lane_mode).toBe('parallel')
  })
})

describe('prepBatch — scratch dirs', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-scratch-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('creates every selected unit\'s attempt scratch dir on disk', async () => {
    setup(runDir)
    await prepBatch({ runDir })
    for (const id of ['scenario-01', 'scenario-02']) {
      const dir = attemptScratchDir(runDir, 'scenario', id, 1)
      expect(existsSync(dir)).toBe(true)
      expect(statSync(dir).isDirectory()).toBe(true)
    }
  })
})

describe('prepBatch — no side effects on events.jsonl', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-events-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('never creates events.jsonl on a fresh, fully-pending run', async () => {
    setup(runDir)
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    await prepBatch({ runDir })
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })

  it('leaves a pre-existing events.jsonl byte-identical (nothing appended, nothing spent)', async () => {
    setup(runDir)
    const seed = '{"kind":"stage_start","stage":"init","attempt":1}\n'
    writeFileSync(join(runDir, 'events.jsonl'), seed)
    const before = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    await prepBatch({ runDir })
    const after = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(after).toBe(before)
  })
})

// Finding 1 (test-coverage gap): a fresh committed result.json with NO pre-existing
// events.jsonl at all must fold in through reconcileFromDisk's own append (exactly one
// `scenario_end`/`reconciled: true`) and nothing else — prepBatch itself must never append
// a scenario_start/spawn event or otherwise charge an attempt for a unit it only reconciled.
describe('prepBatch — folding a fresh result.json with no prior events.jsonl', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-fold-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('appends exactly one reconciled scenario_end and never a scenario_start/spawn; second call is a no-op', async () => {
    setupNoProgress(runDir)
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)

    await prepBatch({ runDir })

    const rawAfterFirst = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    const events = rawAfterFirst.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
    expect(events).toHaveLength(1)
    expect(events[0].kind).toBe('scenario_end')
    expect(events[0].reconciled).toBe(true)
    expect(events.some((e) => e.kind === 'scenario_start')).toBe(false)
    expect(events.some((e) => e.kind === 'spawn')).toBe(false)

    const attemptCount = events.filter(
      (e) => e.kind === 'scenario_start' && e.scenario_id === 'scenario-01',
    ).length
    expect(attemptCount).toBe(0)

    await prepBatch({ runDir })
    const rawAfterSecond = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(rawAfterSecond).toBe(rawAfterFirst)
  })
})

describe('prepBatch — idempotent + generation-stable', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-idem-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a second invocation on unchanged run state returns a byte-identical record (same generations, same batch_hash)', async () => {
    setup(runDir)
    const first = await prepBatch({ runDir })
    const firstBytes = readFileSync(first.path, 'utf8')
    const second = await prepBatch({ runDir })
    const secondBytes = readFileSync(second.path, 'utf8')
    expect(second.record.batch_hash).toBe(first.record.batch_hash)
    expect(second.record.requests.map((r) => r.generation)).toEqual(first.record.requests.map((r) => r.generation))
    expect(secondBytes).toBe(firstBytes)
  })
})

describe('prepBatch — excludes ineligible/terminal units; consults the predicate\'s blocked reasons', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-blocked-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('excludes an already-terminal (pass) unit from requests and reports it in `blocked` with TERMINAL_STATE', async () => {
    setupNoProgress(runDir)
    const taskPath = join(runDir, 'task.json')
    const task = JSON.parse(readFileSync(taskPath, 'utf8'))
    task.scenarios[0].status = 'pass'
    writeFileSync(taskPath, JSON.stringify(task))
    // A matching result.json — the realistic on-disk shape a committed unit leaves —
    // so reconcileFromDisk (called inside prepBatch) has nothing new to fold in either.
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))

    const { record, blocked } = await prepBatch({ runDir })
    expect(record.requests.map((r) => r.unit_id)).toEqual(['scenario-02'])
    expect(blocked.get('scenario-01')?.code).toBe('TERMINAL_STATE')
  })
})

describe('prepBatch — after a unit commits, re-prep drops it and re-selects', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-commit-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('serial (QA_BROWSER_LANES=1): first prep selects scenario-01; after it commits, re-prep selects scenario-02', async () => {
    setupNoProgress(runDir)
    process.env.QA_BROWSER_LANES = '1'

    const first = await prepBatch({ runDir })
    expect(first.record.requests.map((r) => r.unit_id)).toEqual(['scenario-01'])

    // Simulate a real commit the way atomicUnitCommit leaves it: a terminal result.json on
    // disk. prepBatch's own reconcile-on-entry (reconcileFromDisk) folds this into
    // task.json's status before selection runs.
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))

    const second = await prepBatch({ runDir })
    expect(second.record.requests.map((r) => r.unit_id)).toEqual(['scenario-02'])
    expect(second.record.requests[0].generation).toBe(1)
  })
})

describe('prepBatch — manifest_content_hash from the frozen v2 coverage manifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-v2-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('propagates coverage_execution_manifest.json\'s own content_hash onto the record', async () => {
    await setupV2(runDir)
    const { record } = await prepBatch({ runDir })
    expect(record.manifest_content_hash).toBe('fixture-manifest-hash-abc123')
    expect(record.requests.map((r) => r.unit_id)).toEqual([U_LIB])
  })
})

// Finding 2 — reconcile parity: prepBatch must run the SAME second reconcile
// (reconcileProgress) runExecution runs before deriving scenarios/building prompts, so a
// v2 checks-model unit's per-check projected-status glyph (only ever written by
// updateCheckBoxById, INSIDE reconcileProgress) is never stale in a stored dispatch prompt.
// A full sharded-progress + check-journal-driven prompt-text assertion would need a much
// larger fixture than the structural proof below, which is disproportionate for this gap —
// so, per the finding's own fallback, this proves the parity structurally: an uncommitted
// check result's glyph in test_progress (the sharded store's owning shard) is observably
// updated by prepBatch — something reconcileFromDisk alone (called first, and asserted
// elsewhere never to touch test_progress.md/its shards) could never do.
describe('prepBatch — reconcile parity (Finding 2): runs reconcileProgress before deriving scenarios', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-reconcile-progress-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('an uncommitted check result\'s glyph in test_progress is no longer stale-pending after prepBatch', async () => {
    await setupV2WithCheck(runDir)

    // Locate the shard the unit landed in and confirm its Checks-section glyph starts
    // pending — the scaffold's own `- [ ] ` — before anything has reconciled it.
    const manifestBefore = JSON.parse(readFileSync(join(runDir, 'test_progress', 'manifest.json'), 'utf8'))
    const shardId = manifestBefore.shards.find((s) => s.unit_ids.includes(U_CHECK)).id
    const shardPath = join(runDir, 'test_progress', 'shards', `${shardId}.md`)
    expect(readFileSync(shardPath, 'utf8')).toMatch(/- \[ \] `check-date`/)

    // A result.json exists (the on-disk shape a real check commit leaves) carrying the
    // check already resolved to pass. reconcileFromDisk (unit-commit/reconciler.mjs) never
    // reads `check_results` or touches test_progress.md/its shards at all — only
    // reconcileProgress (via loadUnitProjections -> updateCheckBoxById) can flip this glyph.
    mkdirSync(join(runDir, 'scenarios', U_CHECK), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', U_CHECK, 'result.json'), JSON.stringify({
      scenario_id: U_CHECK, status: 'pass', steps_total: 0, steps_pass: 0,
      check_results: [{ check_id: 'check-date', status: 'pass' }],
    }))

    await prepBatch({ runDir })

    expect(readFileSync(shardPath, 'utf8')).toMatch(/- \[x\] `check-date`/)
  })
})

describe('runStage.mjs prep-batch <runDir> (subprocess CLI wiring)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('exits 0 and writes prepared_batch.json, printing a summary WITHOUT the full prompt body', () => {
    setup(runDir)
    const r = spawnSync(process.execPath, [RUNSTAGE, 'prep-batch', runDir], {
      env: { ...process.env, RUN_ID: 'PB-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'batches', 'prepared_batch.json'))).toBe(true)
    const printed = JSON.parse(r.stdout)
    expect(printed.request_count).toBe(2)
    expect(printed.unit_ids).toEqual(['scenario-01', 'scenario-02'])
    expect(r.stdout).not.toContain('playwright-cli') // no prompt body ever printed
  })

  it('exits 1 with a usage message when runDir is omitted', () => {
    const r = spawnSync(process.execPath, [RUNSTAGE, 'prep-batch'], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Usage: runStage\.mjs/)
  })
})

// Task 6's run.sh block mirrors migrate-run-artifacts/ensure-lanes-authed's own arg-guard
// shape (the `$# -gt 2` check) — a prior review of the ensure-lanes-authed verb (Task 5)
// flagged that its run.sh dispatch had no direct bash-level test of this guard, only of
// runStage.mjs itself. Covered here from the start rather than as a follow-up fix.
describe('run.sh prep-batch dispatch (bash)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-prep-runsh-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('dispatches to the node CLI and writes prepared_batch.json', () => {
    setup(runDir)
    const r = spawnSync('bash', [RUN_SH, 'prep-batch', runDir], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'batches', 'prepared_batch.json'))).toBe(true)
  })

  it('requires a runDir argument', () => {
    const r = spawnSync('bash', [RUN_SH, 'prep-batch'], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/requires a runDir/)
  })

  it('errors on a nonexistent runDir rather than creating one', () => {
    const ghostDir = join(tmpdir(), `prep-batch-ghost-${Date.now()}`)
    const r = spawnSync('bash', [RUN_SH, 'prep-batch', ghostDir], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/No run found/)
    expect(existsSync(ghostDir)).toBe(false)
  })

  it('takes no options — an extra positional argument is a usage error, never reaching the node CLI', () => {
    setup(runDir)
    const r = spawnSync('bash', [RUN_SH, 'prep-batch', runDir, '--force'], { encoding: 'utf8', timeout: 15000 })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/takes no options/)
    expect(existsSync(join(runDir, 'batches', 'prepared_batch.json'))).toBe(false)
  })
})
