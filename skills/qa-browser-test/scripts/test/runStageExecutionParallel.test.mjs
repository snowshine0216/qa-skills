import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { deriveSessionName, deriveLaneSessionName } from '../lib/browser-session/sessionName.mjs'
import { initializeProgressStore } from '../lib/progress-tracking/progressStore.mjs'
import { attemptScratchDir } from '../lib/unit-commit/unitContainer.mjs'
import { loadExecBriefing } from '../lib/scenario-execution/scenarioRunner.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

// Two independent (no depends_on) pending scenarios so a parallel batch can pick both.
const TEST_PROGRESS = `# Test Progress — PAR-1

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

function setup(runDir, runId = 'PAR-1') {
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

// N independent (no depends_on) pending scenarios — for batch-cap coverage.
function setupN(runDir, n, runId = 'PAR-1') {
  const ids = Array.from({ length: n }, (_, i) => `scenario-${String(i + 1).padStart(2, '0')}`)
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = ids.map((id, i) => ({ id, title: `S${i + 1}`, priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0 }))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  const body = ids.map((id, i) => `### ${id} — S${i + 1} (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Do thing

**Expected:** ok
**Notes:** none
`).join('\n')
  writeFileSync(join(runDir, 'test_progress.md'), `# Test Progress — ${runId}\n\n## Scenarios\n\n${body}`)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

function runExec(runDir, env) {
  const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
    env: { ...process.env, RUN_ID: 'PAR-1', ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
  expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
  const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
  return { r, manifestPath, manifest: JSON.parse(readFileSync(manifestPath, 'utf8')) }
}

describe('runExecution — parallel lane batching (default 5)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'par-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('default (lanes unset → 5): emits one batch manifest with one lane-pinned request per scenario', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifestPath, manifest } = runExec(runDir, { QA_BROWSER_LANES: '' })
    expect(basename(manifestPath)).toBe('spawn_manifest_exec_batch.json')
    expect(manifest.parallel).toBe(true)
    // Default cap is 5, but a 2-scenario batch provisions only 2 lanes (no idle browsers).
    expect(manifest.lane_count).toBe(2)
    expect(manifest.lane_sessions).toEqual([deriveLaneSessionName(runDir, 1), deriveLaneSessionName(runDir, 2)])
    expect(manifest.requests).toHaveLength(2)

    expect(manifest.requests[0].dispatch.env.QA_BROWSER_PW_SESSION).toBe(deriveLaneSessionName(runDir, 1))
    expect(manifest.requests[1].dispatch.env.QA_BROWSER_PW_SESSION).toBe(deriveLaneSessionName(runDir, 2))

    expect(manifest.requests[0]).toMatchObject({ scenario_id: 'scenario-01', generation: 1, parallel: true })
    expect(manifest.requests[0].dispatch.args.output_file).toMatch(/scenarios\/scenario-01\/attempts\/1\/result\.json$/)
  })

  it('QA_BROWSER_LANES=1: one base session with generation-scoped output', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifestPath, manifest } = runExec(runDir, { QA_BROWSER_LANES: '1' })
    expect(basename(manifestPath)).toBe('spawn_manifest_exec_scenario-01.json')
    expect(manifest.parallel).toBeUndefined()
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].dispatch.env.QA_BROWSER_PW_SESSION).toBe(deriveSessionName(runDir))
    expect(manifest.requests[0].parallel).toBe(false)
    expect(manifest.requests[0].dispatch.args.output_file).toBe(
      join(runDir, 'scenarios', 'scenario-01', 'attempts', '1', 'result.json'),
    )
  })

  it('QA_BROWSER_PARALLEL=false overrides lanes → serial single dispatch', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '5', QA_BROWSER_PARALLEL: 'false' })
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.parallel).toBeUndefined()
  })

  it('caps a batch at the lane count (6 eligible, default 5 → 5 lane-pinned requests)', { timeout: 45000 }, () => {
    setupN(runDir, 6)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '' })
    expect(manifest.lane_count).toBe(5)
    expect(manifest.requests).toHaveLength(5)
    expect(manifest.requests.map(r => r.dispatch.env.QA_BROWSER_PW_SESSION))
      .toEqual([1, 2, 3, 4, 5].map(k => deriveLaneSessionName(runDir, k)))
  })

  it('finalizes a terminal-only scenario scope without expanding to the next pending batch', { timeout: 45000 }, () => {
    setup(runDir)
    mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'), JSON.stringify({
      scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2,
    }))

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'PAR-1', QA_BROWSER_LANES: '1', SCENARIO_FILTER: 'scenario-01' },
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).toBe(0)
    expect(r.stdout).not.toMatch(/SPAWN_MANIFEST/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.execution.status).toBe('completed')
    expect(task.scenarios.find((scenario) => scenario.id === 'scenario-02').status).toBe('out_of_scope')
    const progress = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
    expect(progress).toMatch(/scenario-01[\s\S]*?\*\*Status:\*\* ✅ Pass/)
    expect(progress).not.toMatch(/^### Test \d+:/m)
  })

  it('does not expand a retry-exhausted scope to the next runnable batch', { timeout: 45000 }, () => {
    setup(runDir)
    writeFileSync(join(runDir, 'events.jsonl'), [1, 2, 3].map((attempt) => JSON.stringify({
      kind: 'scenario_start', stage: 'execution', scenario_id: 'scenario-01', attempt,
    })).join('\n') + '\n')

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'PAR-1', QA_BROWSER_LANES: '1', SCENARIO_FILTER: 'scenario-01' },
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).toBe(0)
    expect(r.stdout).not.toMatch(/SPAWN_MANIFEST/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.stages.execution.status).toBe('completed')
    expect(task.scenarios.find((scenario) => scenario.id === 'scenario-02').status).toBe('out_of_scope')
  })
})

// ── Task 4 (fix A2, part 2) — parallel batch selection now routes through the shared
// selectEligibleUnits (coverage-contract/eligibility.mjs) instead of selectUnblockedBatch
// directly. This pins that the refactor preserves the exact same ordered
// skip-and-continue window: a dependency-blocked candidate mid-list does not stop the
// scan, and the batch still fills up to the lane count from the candidates after it.
describe('runExecution — parallel batch selection skips a dependency-blocked candidate without stopping the scan (Task 4 fix A2)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'dep-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  // No test_progress.md — the LEGACY_RESUME path preserves task.json's scenario fields
  // (including `depends_on`) as-is, so a v1 array depends_on gate actually engages.
  function setupMixedDependsOn(dir, runId = 'PAR-DEP-1') {
    mkdirSync(join(dir, 'context'), { recursive: true })
    writeFileSync(join(dir, 'context', 'qa_plan_input.md'), 'decoy')
    writeFileSync(join(dir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
    writeFileSync(join(dir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))

    const base = defaultTask(runId, '/plan.md', null, {})
    for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
      base.stages[k].status = 'completed'
    }
    writeFileSync(join(dir, 'task.json'), JSON.stringify({
      ...base,
      status: 'in_progress',
      scenarios: [
        { id: 'scenario-01', title: 'Alpha', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0 },
        // Depends on scenario-01 reaching 'pass' — scenario-01 is still 'pending', so this
        // stays unmet. The batch must skip it and keep scanning rather than stopping here.
        { id: 'scenario-02', title: 'Bravo', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, depends_on: ['scenario-01'] },
        { id: 'scenario-03', title: 'Charlie', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0 },
      ],
    }))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  }

  it('fills a 2-lane batch with scenario-01 and scenario-03, in order, never dispatching the blocked scenario-02', { timeout: 45000 }, () => {
    setupMixedDependsOn(runDir)
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, QA_BROWSER_LANES: '2' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests.map((req) => req.scenario_id)).toEqual(['scenario-01', 'scenario-03'])
  })
})

// ── Task 17 — sharded (v2) parallel result ingestion loses no updates ──────
//
// Two independent v2 units in DIFFERENT families (so they land in DIFFERENT
// shards). Both results are placed on disk together — as a completed
// parallel-lane batch would leave them — before the ONE runExecution call
// that ingests them. The driver remains the single progress writer (a plain
// sequential for-loop, no lock): this proves that sequential in-process
// consumption of a batch that was dispatched in parallel loses no update.

const U_LIB = 'scenario-01--Library-Dashboard--view'
const U_WS = 'scenario-02--Webstation-Editor--view'

function makeParallelV2CoverageManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [
      { id: 'scenario-01', title: 'Alpha', priority: 'P1' },
      { id: 'scenario-02', title: 'Bravo', priority: 'P1' },
    ],
    execution_units: [
      { id: U_LIB, source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: U_WS, source_scenario_id: 'scenario-02', surface: 'Webstation-Editor', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [],
    dependencies: [],
  }
}

async function setupV2Parallel(runDir, runId = 'PAR-SHARD-1') {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeParallelV2CoverageManifest()))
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

function writeShardedResult(runDir, unitId, result) {
  mkdirSync(join(runDir, 'scenarios', unitId), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', unitId, 'result.json'), JSON.stringify(result))
}

describe('runExecution — sharded (v2) parallel result ingestion loses no updates (Task 17)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'shar-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('ingests both units\' results from a completed parallel batch into their respective owning shards, in one pass', { timeout: 45000 }, async () => {
    await setupV2Parallel(runDir)
    writeShardedResult(runDir, U_LIB, { scenario_id: U_LIB, status: 'pass', steps_total: 1, steps_pass: 1 })
    writeShardedResult(runDir, U_WS, { scenario_id: U_WS, status: 'fail', steps_total: 1, steps_pass: 0 })

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'PAR-SHARD-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)

    const manifest = JSON.parse(readFileSync(join(runDir, 'test_progress', 'manifest.json'), 'utf8'))
    const libShardId = manifest.shards.find((s) => s.unit_ids.includes(U_LIB)).id
    const wsShardId = manifest.shards.find((s) => s.unit_ids.includes(U_WS)).id
    expect(libShardId).not.toBe(wsShardId) // fixture guard: distinct families -> distinct shards

    const libShard = readFileSync(join(runDir, 'test_progress', 'shards', `${libShardId}.md`), 'utf8')
    const wsShard = readFileSync(join(runDir, 'test_progress', 'shards', `${wsShardId}.md`), 'utf8')
    expect(libShard).toMatch(/\*\*Status:\*\* ✅ Pass/)
    expect(libShard).toMatch(/1\. \[x\] </)
    expect(wsShard).toMatch(/\*\*Status:\*\* ❌ Fail/)
    expect(wsShard).toMatch(/1\. \[!\] </)
  })
})

// ── Task 3 (checklist 3, A8) — manifest env + scratch-directory creation wiring.
// Real (subprocess) runExecution dispatch: the scratch dir must exist on disk BEFORE the
// manifest is written (the briefing's "It already exists" claim must be true in a real run,
// not just a unit test of the pure builder), the written manifest's requests must carry
// QA_BROWSER_SCRATCH_DIR/TMPDIR, and the prompt body must carry the substituted briefing
// (no shared /tmp/finding.json survives once a real run dispatches).
describe('runExecution — attempt scratch dir created + wired through a real dispatch (Task 3, A8, parallel)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'scra-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('creates each dispatched scenario\'s scratch dir on disk before/as the batch manifest is emitted', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '' })
    expect(manifest.requests).toHaveLength(2)

    for (const scenarioId of ['scenario-01', 'scenario-02']) {
      const expectedScratch = attemptScratchDir(runDir, 'scenario', scenarioId, 1)
      expect(existsSync(expectedScratch)).toBe(true)
      expect(statSync(expectedScratch).isDirectory()).toBe(true)
    }
  })

  it('each request\'s env carries QA_BROWSER_SCRATCH_DIR pointing at its own attempt scratch dir, and never overrides TMPDIR', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '' })
    const req0 = manifest.requests.find((r) => r.scenario_id === 'scenario-01')
    const req1 = manifest.requests.find((r) => r.scenario_id === 'scenario-02')
    const expected0 = attemptScratchDir(runDir, 'scenario', 'scenario-01', 1)
    const expected1 = attemptScratchDir(runDir, 'scenario', 'scenario-02', 1)
    expect(req0.dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected0)
    expect(req1.dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expected1)
    expect(expected0).not.toBe(expected1)
    // TMPDIR stays the host's — see scenarioRunnerTmpdirSocketCap.test.mjs.
    expect(req0.dispatch.env).not.toHaveProperty('TMPDIR')
    expect(req1.dispatch.env).not.toHaveProperty('TMPDIR')
  })

  it('each request\'s prompt body carries the substituted briefing for its OWN scratch dir, and never the shared /tmp/finding.json path', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '' })
    const briefingTemplate = loadExecBriefing()
    expect(briefingTemplate).toContain('{{SCRATCH_DIR}}')

    for (const scenarioId of ['scenario-01', 'scenario-02']) {
      const req = manifest.requests.find((r) => r.scenario_id === scenarioId)
      const expectedScratch = attemptScratchDir(runDir, 'scenario', scenarioId, 1)
      const prompt = req.dispatch.args.task
      expect(prompt).toContain('## Execution Briefing — Filesystem Discipline')
      expect(prompt).toContain(expectedScratch)
      expect(prompt).not.toContain('{{SCRATCH_DIR}}')
      expect(prompt).not.toContain('/tmp/finding.json')
      expect(prompt).toContain(`${expectedScratch}/finding.json`)
    }

    // The two prompts must never cross-reference each other's scratch dir.
    const prompt0 = manifest.requests.find((r) => r.scenario_id === 'scenario-01').dispatch.args.task
    const scratch1 = attemptScratchDir(runDir, 'scenario', 'scenario-02', 1)
    expect(prompt0).not.toContain(scratch1)
  })
})

// Serial sibling of the parallel dispatch coverage above — QA_BROWSER_LANES=1 routes through
// buildScenarioManifest's non-parallel branch, but attemptScratchDir is unit-generic so the
// serial request gets the exact same per-attempt scratch treatment, not a shared fallback.
describe('runExecution — attempt scratch dir created + wired through a real dispatch (Task 3, A8, serial)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'sscr-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('creates the dispatched scenario\'s scratch dir on disk before/as the serial manifest is emitted', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '1' })
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.parallel).toBeUndefined()

    const expectedScratch = attemptScratchDir(runDir, 'scenario', 'scenario-01', 1)
    expect(existsSync(expectedScratch)).toBe(true)
    expect(statSync(expectedScratch).isDirectory()).toBe(true)
  })

  it('the request\'s env carries QA_BROWSER_SCRATCH_DIR for this attempt, and never overrides TMPDIR', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '1' })
    const expectedScratch = attemptScratchDir(runDir, 'scenario', 'scenario-01', 1)
    expect(manifest.requests[0].dispatch.env.QA_BROWSER_SCRATCH_DIR).toBe(expectedScratch)
    expect(manifest.requests[0].dispatch.env).not.toHaveProperty('TMPDIR')
  })

  it('the prompt body carries the substituted briefing and never the shared /tmp/finding.json path', { timeout: 45000 }, () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '1' })
    const expectedScratch = attemptScratchDir(runDir, 'scenario', 'scenario-01', 1)
    const prompt = manifest.requests[0].dispatch.args.task
    expect(prompt).toContain('## Execution Briefing — Filesystem Discipline')
    expect(prompt).toContain(expectedScratch)
    expect(prompt).not.toContain('{{SCRATCH_DIR}}')
    expect(prompt).not.toContain('/tmp/finding.json')
    expect(prompt).toContain(`${expectedScratch}/finding.json`)
  })
})
