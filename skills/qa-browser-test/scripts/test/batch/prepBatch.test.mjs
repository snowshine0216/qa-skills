// Task 6 (checklist 3, batch orchestration ergonomics, fix A5/A8) — I/O tests for
// prepBatch({ runDir }). Fixture shape mirrors runStageExecutionParallel.test.mjs's
// `setup`/`setupN` (two independent pending scenarios; no depends_on so a batch can pick
// both) — that file's helpers are module-local (not exported), so the same shapes are
// reproduced here rather than re-derived from scratch.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { attemptResultPath, attemptScratchDir } from '../../lib/unit-commit/unitContainer.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { commitUnit } from '../../lib/unit-commit/atomicUnitCommit.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { computeBatchHash, validatePreparedBatch } from '../../lib/batch/preparedBatch.mjs'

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
// spawns x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS. lib/spawnTimeoutBudget.mjs enforces
// that arithmetic and fails the build when it does not hold; the explicit
// per-test timeouts below exist to satisfy it, not because the tests are slow.
const SPAWN_TIMEOUT_MS = 15000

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

function writePreparedMarkManifest(runDir, requests) {
  const manifestPath = join(runDir, 'spawn_manifest_exec_batch.json')
  writeFileSync(manifestPath, JSON.stringify({ requests: requests.map((entry) => ({
    generation: entry.generation,
    dispatch: { agentName: 'qa-scenario-executor', args: { output_file: entry.output_path },
      env: { QA_BROWSER_UNIT_ID: entry.unit_id } },
  })) }))
  return manifestPath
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
      {
        check_id: 'check-date', check_kind: 'acceptance', unit_id: U_CHECK,
        source_scenario_id: 'scenario-01',
        action: 'Open the group-header kebab ▸ **Move to** ▸ **New Page** for the group',
        expected: 'It is removed from the source and present at the destination',
        fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required',
      },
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

// A complete, distinct 2-lane account set — the ONLY configuration that legitimately fans a
// batch out across lanes. CRITICAL 1: an incomplete or duplicated set resolves to
// `serial-fallback`, which now narrows selection to a single laneless request, so any test
// that wants more than one request in a batch must set real per-lane accounts. Passwords are
// obvious sentinels, never real credentials.
function setParallelLanes(count = 2) {
  process.env.QA_BROWSER_LANES = String(count)
  for (let k = 1; k <= count; k += 1) {
    process.env[`QA_LANE_${k}_USER`] = `lane-${k}-user`
    process.env[`QA_LANE_${k}_PASS`] = `lane-${k}-password-sentinel`
  }
}

function parallelLaneEnv(count = 2) {
  const pairs = Array.from({ length: count }, (_, i) => [
    [`QA_LANE_${i + 1}_USER`, `lane-${i + 1}-user`],
    [`QA_LANE_${i + 1}_PASS`, `lane-${i + 1}-password-sentinel`],
  ]).flat()
  return { QA_BROWSER_LANES: String(count), ...Object.fromEntries(pairs) }
}

// Env isolation: prepBatch merges process.env with loadDotenv(), so lane cleanup alone is not
// enough. Each test owns an empty dotenv root as well as its lane variables. QA_LANE_<k>_*
// (k=1..5, MAX_LANES) are explicitly cleared for every test; a test that wants them sets its
// own.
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

describe('prepBatch — prepared_batch.json shape', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'prep-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes a canonical, self-validating record at <runDir>/batches/prepared_batch.json', async () => {
    setup(runDir)
    const { record, path } = await prepBatch({ runDir })
    expect(path).toBe(join(runDir, 'batches', 'prepared_batch.json'))
    expect(existsSync(path)).toBe(true)
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(record)
    expect(record.layout_version).toBe(2)
    expect(record.manifest_content_hash).toBeNull() // v1 run, no frozen manifest
    expect(typeof record.lane_mode).toBe('string')
    expect(record.batch_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(() => validatePreparedBatch(record)).not.toThrow()
  })

  it('includes one request per eligible unit, ordered by testable-unit order, each with the full request shape', async () => {
    setup(runDir)
    setParallelLanes(2)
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
    expect(record.requests[0].output_path).toBe(
      attemptResultPath(runDir, 'scenario', 'scenario-01', 1),
    )
  })

  it('reports lane_mode "serial-fallback" (never silently "parallel") when lane accounts are missing', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    const { record } = await prepBatch({ runDir })
    expect(record.lane_mode).toBe('serial-fallback')
    // CRITICAL 1: a fallback is a fallback to ONE serial lane on the shared default
    // account. Selection is narrowed to a single request, and that request carries no
    // lane — it must never fan out across lane sessions that all resolve to one account.
    expect(record.requests).toHaveLength(1)
    expect(record.requests[0].lane).toBeNull()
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

  it('fails closed instead of migrating an active v1 prepared batch', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const { record, path } = await prepBatch({ runDir })
    const manifestPath = writePreparedMarkManifest(runDir, record.requests)
    await markUnitDispatched({
      runDir,
      kind: 'scenario',
      unitId: record.requests[0].unit_id,
      subagent: 'qa-scenario-executor',
      attempt: record.requests[0].generation,
      outputPath: record.requests[0].output_path,
      manifestPath,
    })
    const legacy = { ...record, layout_version: 1 }
    legacy.batch_hash = computeBatchHash(legacy)
    writeFileSync(path, JSON.stringify(legacy))

    await expect(prepBatch({ runDir })).rejects.toMatchObject({ code: 'INVALID_PREPARED_BATCH' })
    expect(JSON.parse(readFileSync(path, 'utf8')).layout_version).toBe(1)
  })
})

describe('prepBatch — scratch dirs', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'scra-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('creates every selected unit\'s attempt scratch dir on disk', async () => {
    setup(runDir)
    setParallelLanes(2)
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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'even-')) })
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
describe('prepBatch — raw results require exact commit authority', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'fold-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('keeps raw result pending, then preserves one digest-bearing committed end across re-prep', async () => {
    setupNoProgress(runDir)
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)

    await prepBatch({ runDir })
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'))).scenarios[0].status).toBe('pending')

    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1, generation: 1 })
    const rawAfterCommit = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    const events = rawAfterCommit.trim().split('\n').filter(Boolean).map(JSON.parse)
    expect(events.filter((event) => event.kind === 'scenario_end')).toHaveLength(1)
    expect(events.find((event) => event.kind === 'scenario_end')?.canonical_result_sha256)
      .toMatch(/^[a-f0-9]{64}$/)
    expect(existsSync(join(runDir, 'scenarios', 'scenario-01', 'attempts', '1',
      'planned_active_receipt.json'))).toBe(true)
    const first = await prepBatch({ runDir }), firstBatch = readFileSync(first.path, 'utf8')
    const eventsAfterFirst = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    const second = await prepBatch({ runDir }), secondBatch = readFileSync(second.path, 'utf8')
    expect(second.record.batch_hash).toBe(first.record.batch_hash)
    expect(secondBatch).toBe(firstBatch)
    expect(eventsAfterFirst).toBe(rawAfterCommit)
    expect(readFileSync(join(runDir, 'events.jsonl'), 'utf8')).toBe(eventsAfterFirst)
  })
})

describe('prepBatch — idempotent + generation-stable', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'idem-')) })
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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'bloc-')) })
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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'comm-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('serial (QA_BROWSER_LANES=1): first prep selects scenario-01; after it commits, re-prep selects scenario-02', async () => {
    setupNoProgress(runDir)
    process.env.QA_BROWSER_LANES = '1'

    const first = await prepBatch({ runDir })
    expect(first.record.requests.map((r) => r.unit_id)).toEqual(['scenario-01'])

    // A raw result alone remains pending until the unit commit freezes terminal authority.
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
    await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-01', attempt: 1, generation: 1 })

    const second = await prepBatch({ runDir })
    expect(second.record.requests.map((r) => r.unit_id)).toEqual(['scenario-02'])
    expect(second.record.requests[0].generation).toBe(1)
  })
})

describe('prepBatch — manifest_content_hash from the frozen v2 coverage manifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'v2-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('propagates coverage_execution_manifest.json\'s own content_hash onto the record', async () => {
    await setupV2(runDir)
    const { record } = await prepBatch({ runDir })
    expect(record.manifest_content_hash).toBe('fixture-manifest-hash-abc123')
    expect(record.requests.map((r) => r.unit_id)).toEqual([U_LIB])
  })

  it('hydrates v2 check semantics into the prepared prompt', async () => {
    await setupV2WithCheck(runDir)
    const runPath = join(runDir, 'run.json')
    const run = JSON.parse(readFileSync(runPath, 'utf8'))
    writeFileSync(runPath, JSON.stringify({
      ...run, probes: { c2Enabled: true, reason: 'test opt-in' },
    }))
    const { record } = await prepBatch({ runDir })
    expect(record.requests[0].prompt).toMatch(/Undo \/ redo/)
    expect(record.requests[0].prompt).toMatch(/Residual sweep/)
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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'prog-')) })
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

// CRITICAL 1 (execution-verified review finding): a `serial-fallback` decision means every
// lane would resolve to the SAME shared QA_LIBRARY_DEFAULT_USER account. Prep used to size
// its selection limit and lane fan-out purely from resolveLaneCount, so a 3-lane run with
// an incomplete/duplicated lane-account set emitted 3 requests on 3 distinct lane sessions
// while stamping lane_mode:'serial-fallback' — and dispatch then booked 3 concurrent
// attempts that all logged in as one account (SKILL.md's hard prohibition, observed as
// contamination in BCIN-8324). Prep must narrow to exactly ONE laneless request, and the
// fallback must be LOUD (formatLaneFallbackWarning had exactly one caller before this fix,
// inside the verb dispatch skips for a non-parallel batch — so nothing printed at all).
describe('prepBatch — CRITICAL 1: a serial-fallback never fans out across lanes', () => {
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

  it('duplicated lane accounts (lanes 1 and 2 share one user) → ONE laneless request, warned loudly', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '3'
    process.env.QA_LANE_1_USER = 'shared-account'
    process.env.QA_LANE_1_PASS = 'lane-1-password-sentinel'
    process.env.QA_LANE_2_USER = 'shared-account'
    process.env.QA_LANE_2_PASS = 'lane-2-password-sentinel'
    process.env.QA_LANE_3_USER = 'distinct-account'
    process.env.QA_LANE_3_PASS = 'lane-3-password-sentinel'

    const { record } = await prepBatch({ runDir })

    expect(record.lane_mode).toBe('serial-fallback')
    expect(record.requests).toHaveLength(1)
    expect(record.requests[0].lane).toBeNull()
    expect(warnings()).toMatch(/\[LANE-ACCOUNTS\]/)
    expect(warnings()).toMatch(/duplicate accounts/)
  })

  it('missing lane accounts → ONE laneless request, warned loudly with the missing var names', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '3'

    const { record } = await prepBatch({ runDir })

    expect(record.lane_mode).toBe('serial-fallback')
    expect(record.requests).toHaveLength(1)
    expect(record.requests[0].lane).toBeNull()
    expect(warnings()).toMatch(/\[LANE-ACCOUNTS\].*QA_LANE_1_USER/s)
  })

  it('a complete, distinct lane-account set still fans out normally and prints no fallback warning', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'user-one'
    process.env.QA_LANE_1_PASS = 'lane-1-password-sentinel'
    process.env.QA_LANE_2_USER = 'user-two'
    process.env.QA_LANE_2_PASS = 'lane-2-password-sentinel'

    const { record } = await prepBatch({ runDir })

    expect(record.lane_mode).toBe('parallel')
    expect(record.requests).toHaveLength(2)
    expect(record.requests.every((r) => typeof r.lane === 'string')).toBe(true)
    expect(warnings()).not.toMatch(/\[LANE-ACCOUNTS\]/)
  })
})

// CRITICAL 2 (execution-verified review finding): prep-batch is documented as "spends no
// attempt, appends no event — safe to re-run", but it overwrote batches/prepared_batch.json
// unconditionally. Re-running it while a dispatched batch is still in flight retargeted
// generation N+1, which (a) made commit-batch throw BATCH_NOT_DISPATCHED so the finished
// gen-N results could no longer be committed through the batch verbs at all, and (b) let
// dispatch-batch re-book a second irreversible attempt (and a second real login) for units
// that had already produced a passing result. Re-prep must refuse while any request in the
// existing record is dispatched-but-uncommitted.
describe('prepBatch — event-derived slot fill', () => {
  let runDir
  let warnSpy
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'infl-'))
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    warnSpy.mockRestore()
    rmSync(runDir, { recursive: true, force: true })
  })

  // Books scenario_start/spawn for every request in the prepared batch (what dispatch-batch
  // does), then writes a genuine passing result at each request's own output_path — the
  // exact "finished but not yet committed" state the reviewer reproduced.
  async function dispatchAndFinish(record) {
    writePreparedMarkManifest(runDir, record.requests)
    for (const r of record.requests) {
      await markUnitDispatched({
        runDir, kind: 'scenario', unitId: r.unit_id, subagent: 'qa-scenario-executor',
        manifestPath: join(runDir, 'spawn_manifest_exec_batch.json'), attempt: r.generation,
      })
      mkdirSync(dirname(r.output_path), { recursive: true })
      writeFileSync(r.output_path, JSON.stringify({
        scenario_id: r.unit_id, status: 'pass', steps_total: 2, steps_pass: 2,
      }))
    }
  }

  it('prepares the next eligible request while another request remains active', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'user-one'
    process.env.QA_LANE_1_PASS = 'lane-1-password-sentinel'
    process.env.QA_LANE_2_USER = 'user-two'
    process.env.QA_LANE_2_PASS = 'lane-2-password-sentinel'

    const { record, path } = await prepBatch({ runDir })
    expect(record.requests).toHaveLength(2)
    writePreparedMarkManifest(runDir, record.requests)
    await markUnitDispatched({
      runDir, kind: 'scenario', unitId: record.requests[0].unit_id, subagent: 'qa-scenario-executor',
      manifestPath: join(runDir, 'spawn_manifest_exec_batch.json'), attempt: record.requests[0].generation,
    })

    const next = await prepBatch({ runDir })
    expect(next.path).toBe(path)
    expect(next.record.requests.map((request) => request.unit_id)).toEqual(['scenario-01', 'scenario-02'])
  })

  it('does not retarget the generation of an active request', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '2'
    process.env.QA_LANE_1_USER = 'user-one'
    process.env.QA_LANE_1_PASS = 'lane-1-password-sentinel'
    process.env.QA_LANE_2_USER = 'user-two'
    process.env.QA_LANE_2_PASS = 'lane-2-password-sentinel'

    const { record } = await prepBatch({ runDir })
    writePreparedMarkManifest(runDir, record.requests)
    await markUnitDispatched({
      runDir, kind: 'scenario', unitId: record.requests[0].unit_id, subagent: 'qa-scenario-executor',
      manifestPath: join(runDir, 'spawn_manifest_exec_batch.json'), attempt: record.requests[0].generation,
    })

    const { record: next } = await prepBatch({ runDir })
    expect(next.requests.find((request) => request.unit_id === record.requests[0].unit_id)?.generation)
      .toBe(record.requests[0].generation)
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('re-prep is still a clean no-op once every dispatched request has committed', async () => {
    setup(runDir)
    process.env.QA_BROWSER_LANES = '1'
    const { record, path } = await prepBatch({ runDir })
    await dispatchAndFinish(record)

    // A committed unit is terminal — reconcileFromDisk folds the canonical result.json into
    // task.json and appends the scenario_end that clears the in-flight condition.
    const second = await prepBatch({ runDir })
    expect(second.path).toBe(path)
    expect(second.record.requests.map((r) => r.unit_id)).toEqual(['scenario-02'])
  })
})

// IMPORTANT 4 (execution-verified review finding): run.sh's prep-batch/dispatch-batch/
// commit-batch branches `exit` long before it sources the parsed env exports, so `.env`
// never reaches process.env for these verbs. prepBatch read its lane COUNT from
// process.env but its lane CREDENTIALS from mergeConfig(process.env, loadDotenv()) — an
// operator whose .env says "serial" got a 5-lane batch whose accounts then resolved to
// serial-fallback, i.e. CRITICAL 1 as the DEFAULT outcome. Proven in a subprocess with a
// real .env: lib/env.mjs's loadDotenv resolves a relative '.env' against the main worktree
// root, falling back to process.cwd() when git cannot answer — so a non-repo cwd makes the
// temp dir's own .env the one the CLI reads, with no mocking anywhere.
describe('prep-batch — IMPORTANT 4: lane count comes from the SAME merged env as the credentials', () => {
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

  it('a .env asking for serial yields a 1-request serial batch even though process.env names no lane count', { timeout: 45000 }, () => {
    setup(runDir)
    writeFileSync(join(envHome, '.env'), 'QA_BROWSER_PARALLEL=false\nQA_BROWSER_LANES=1\n')
    const childEnv = { ...process.env, RUN_ID: 'PB-DOTENV' }
    delete childEnv.QA_BROWSER_LANES
    delete childEnv.QA_BROWSER_PARALLEL
    childEnv.QA_SKILLS_MAIN_ROOT = envHome
    childEnv.QA_SKILLS_HOME = envHome

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'prep-batch', runDir], {
      cwd: envHome, env: childEnv, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).toBe(0)
    const printed = JSON.parse(r.stdout)
    expect(printed.lane_mode).toBe('serial')
    expect(printed.request_count).toBe(1)
  })
})

describe('runStage.mjs prep-batch <runDir> (subprocess CLI wiring)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('forwards --session-owner-dir and pins the exact owner in prepared state', { timeout: 45000 }, () => {
    setup(runDir)
    const sessionOwnerDir = join(runDir, 'pinned-owner')
    mkdirSync(sessionOwnerDir)
    const env = { ...process.env, RUN_ID: 'PB-OWNER', QA_BROWSER_LANES: '1' }

    const r = spawnResilient(process.execPath, [
      RUNSTAGE, 'prep-batch', runDir, '--session-owner-dir', sessionOwnerDir,
    ], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(r.status).toBe(0)
    const record = JSON.parse(readFileSync(join(runDir, 'batches', 'prepared_batch.json'), 'utf8'))
    expect(record.session_owner_dir).toBe(sessionOwnerDir)
    expect(record.requests[0].prompt).toContain(`cd -- '${sessionOwnerDir}'`)
  })

  it('exits 0 and writes prepared_batch.json, printing a summary WITHOUT the full prompt body', { timeout: 45000 }, () => {
    setup(runDir)
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'prep-batch', runDir], {
      env: { ...process.env, RUN_ID: 'PB-1', ...parallelLaneEnv(2) }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'batches', 'prepared_batch.json'))).toBe(true)
    const printed = JSON.parse(r.stdout)
    expect(printed.request_count).toBe(2)
    expect(printed.unit_ids).toEqual(['scenario-01', 'scenario-02'])
    expect(r.stdout).not.toContain('playwright-cli') // no prompt body ever printed
  })

  it('exits 1 with a usage message when runDir is omitted', { timeout: 45000 }, () => {
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'prep-batch'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'runs-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('dispatches to the node CLI and writes prepared_batch.json', () => {
    setup(runDir)
    const r = spawnResilient('bash', [RUN_SH, 'prep-batch', runDir], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(existsSync(join(runDir, 'batches', 'prepared_batch.json'))).toBe(true)
  })

  it('requires a runDir argument', () => {
    const r = spawnResilient('bash', [RUN_SH, 'prep-batch'], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/requires a runDir/)
  })

  it('errors on a nonexistent runDir rather than creating one', () => {
    const ghostDir = join(tmpdir(), `prep-batch-ghost-${Date.now()}`)
    const r = spawnResilient('bash', [RUN_SH, 'prep-batch', ghostDir], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/No run found/)
    expect(existsSync(ghostDir)).toBe(false)
  })

  it('takes no options — an extra positional argument is a usage error, never reaching the node CLI', () => {
    setup(runDir)
    const r = spawnResilient('bash', [RUN_SH, 'prep-batch', runDir, '--force'], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/takes no options/)
    expect(existsSync(join(runDir, 'batches', 'prepared_batch.json'))).toBe(false)
  })
})
