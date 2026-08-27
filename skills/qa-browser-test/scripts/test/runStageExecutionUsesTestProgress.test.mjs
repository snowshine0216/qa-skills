import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { initializeProgressStore } from '../lib/progress-tracking/progressStore.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

const TEST_PROGRESS = `# Test Progress — TP-1

## Scenarios

### scenario-01 — Login Smoke (P1)
**Status:** ⏳ Pending
**Uses:** library.default + library.admin
**Steps:**
1. [ ] Navigate to {library.default.url}
2. [ ] Sign in as {library.admin.user}
3. [ ] Verify dashboard renders
4. [ ] Open report
5. [ ] Run report
6. [ ] Verify rows
7. [ ] Sign out

**Expected:** Smoke pass.
**Notes:** none
`

const QA_PLAN_INPUT_DECOY = `Decoy
- Cat
        - Sub
            - WRONG TITLE <P1>
                - Decoy step
`

function setup(runDir, runId = 'TP-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy',
  }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), QA_PLAN_INPUT_DECOY)
  writeFileSync(join(runDir, 'test_progress.md'), TEST_PROGRESS)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

describe('runExecution — uses test_progress.md as the canonical source', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'tp-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits a manifest for scenario-01 with all 7 steps from test_progress.md', { timeout: 45000 }, () => {
    setup(runDir)
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const prompt = manifest.requests[0].dispatch.args.task
    expect(prompt).toContain('Login Smoke')
    expect(prompt).not.toContain('WRONG TITLE')
    const stepCount = (prompt.match(/^\d+\. Action:/gm) || []).length
    expect(stepCount).toBe(7)
  })

  it('hard-fails Stage 6 when test_progress.md is absent and no scenario state exists', { timeout: 45000 }, () => {
    setup(runDir)
    rmSync(join(runDir, 'test_progress.md'))
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/test_progress.md is missing/i)
  })

  it('preserves steps_pass/lessons_captured/screenshots for terminal scenarios on re-parse', { timeout: 45000 }, () => {
    // Set up a task where scenario-01 is already terminal (pass, steps_pass:3)
    // and scenario-02 is pending. On re-entry, scenario-01 must keep its fields.
    const t = defaultTask('TP-1', '/plan.md', null, {})
    for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
      t.stages[k].status = 'completed'
    }
    t.scenarios = [
      { id: 'scenario-01', title: 'Login Smoke', priority: 'P1', status: 'pass', steps_total: 3, steps_pass: 3, lessons_captured: 1, screenshots: ['s1.png'] },
      { id: 'scenario-02', title: 'Dashboard Load', priority: 'P2', status: 'pending', steps_total: 0, steps_pass: 0, lessons_captured: 0, screenshots: [] },
    ]
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      ...defaultRun('TP-1'), strategy_test_run_dir: '/tmp/no-strategy',
    }))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'),
      JSON.stringify({ envs: {}, project: 'TP-1', headless: true }))
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'decoy')
    writeFileSync(join(runDir, 'objects_to_create.json'),
      JSON.stringify({ standalone_files: [], strategy_objects: [] }))
    writeFileSync(join(runDir, 'test_progress.md'), `# Test Progress — TP-1

## Scenarios

### scenario-01 — Login Smoke (P1)
**Status:** ✅ Pass
**Steps:**
1. [x] Navigate
2. [x] Sign in
3. [x] Verify

**Expected:** ok
**Notes:** none

### scenario-02 — Dashboard Load (P2)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open dashboard
2. [ ] Verify widgets

**Expected:** loads
**Notes:** none
`)

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    // Stage dispatches scenario-02, so SPAWN_MANIFEST is emitted and task.json is saved
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const s1 = saved.scenarios.find(s => s.id === 'scenario-01')
    expect(s1).toBeDefined()
    expect(s1.steps_pass).toBe(3)
    expect(s1.lessons_captured).toBe(1)
    expect(s1.screenshots).toEqual(['s1.png'])
  })
})

// ── Task 17 obligation 1 — canonical (sharded) runs must not crash the init guard ──
//
// resolveProgressPath returns undefined for a canonical run (readProgress
// succeeded with the sharded format, whose sourcePaths carries no legacyPath
// key). Before the fix, `fileExists(undefined)` silently resolved false and
// runExecution's init-progress-file block called `initProgressFile(undefined,
// ...)` — a raw TypeError — on EVERY canonical run reaching Stage 6, even
// though its progress store already exists (created by the planning stage).

const V2_UNIT_ID = 'scenario-01--Library-Dashboard--view'

function makeV2CoverageManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Dashboard smoke', priority: 'P1' }],
    execution_units: [
      { id: V2_UNIT_ID, source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [],
    dependencies: [],
  }
}

async function setupV2CanonicalRun(runDir, runId = 'TP-SHARD-1') {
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

describe('runExecution — canonical (sharded) progress store (Task 17 obligation 1)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'shar-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('dispatches from an already-initialized canonical store without the init-guard TypeError', { timeout: 45000 }, async () => {
    await setupV2CanonicalRun(runDir)

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-SHARD-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).toBe(0)
    expect(r.stderr).not.toMatch(/TypeError/)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    // The canonical branch must be a no-op here — no legacy monolith ever
    // gets created beside the (already-initialized) canonical directory.
    expect(existsSync(join(runDir, 'test_progress.md'))).toBe(false)
    expect(existsSync(join(runDir, 'test_progress'))).toBe(true)
  })
})

// ── Fix A1 (Task 2) — v2 execution-time reconcile through materializeProjection ──
//
// A legacy (transitional) v2 test_progress.md monolith whose markdown DROPPED one
// browser unit's section entirely (truncation/corruption/stale-resume — the same
// shape as the BCIN-8337 244-vs-190 regression manifestReconcile.test.mjs pins at the
// pure-function level). Before this fix, runExecution's wholesale rebuild
// (reconcileScenariosWithTask) silently drops the missing unit from task.scenarios —
// it just vanishes. After the fix, a frozen coverage manifest routes the rebuild
// through materializeProjection: the missing unit is restored (seeded pending, or —
// if a result.json already exists for it on disk — folded from that result in the SAME
// pass, since it is back in updatedTask.scenarios before the per-scenario consume loop
// runs).
const UNIT_A = 'scenario-01--Library-Report--authoring'
const UNIT_B = 'scenario-01--Library-Report--consumption'

function makeTruncationManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
    execution_units: [
      { id: UNIT_A, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: UNIT_B, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [],
    dependencies: [],
  }
}

// Only UNIT_A has a section — UNIT_B's is entirely absent, simulating the truncation.
const TRUNCATED_V2_PROGRESS_MD = `# Test Progress — TRUNC-A1

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Blocked: 0
- Pending: 1

## Scenarios

<!-- unit: ${UNIT_A} -->
### ${UNIT_A} — Metric formatting authoring
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the report
2. [ ] Verify the metric

**Checks:**
(none)
`

function setupTruncatedV2Run(runDir, runId = 'TRUNC-A1') {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeTruncationManifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  writeFileSync(join(runDir, 'test_progress.md'), TRUNCATED_V2_PROGRESS_MD)

  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  // Both units already seeded (as Task 2's freeze-time fix would have done) —
  // this is the "truncated task.json" the plan's Step 1(b)/(c) describe.
  t.scenarios = [
    { id: UNIT_A, title: 'Metric formatting', priority: 'P1', status: 'pending' },
    { id: UNIT_B, title: 'Metric formatting', priority: 'P1', status: 'pending' },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
}

describe('runExecution — v2 manifest-driven materialization restores a unit dropped from test_progress.md (fix A1, Task 2)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ta1-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('restores the dropped unit as pending in task.json.scenarios instead of silently vanishing it', { timeout: 45000 }, () => {
    setupTruncatedV2Run(runDir)

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TRUNC-A1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.scenarios.map((s) => s.id).sort()).toEqual([UNIT_A, UNIT_B].sort())
    const unitB = task.scenarios.find((s) => s.id === UNIT_B)
    expect(unitB.status).toBe('pending')
  })

  it('folds an on-disk result.json for the dropped unit in the SAME pass (today it is invisible)', { timeout: 45000 }, () => {
    setupTruncatedV2Run(runDir)
    mkdirSync(join(runDir, 'scenarios', UNIT_B), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', UNIT_B, 'result.json'), JSON.stringify({
      scenario_id: UNIT_B, status: 'pass', steps_total: 2, steps_pass: 2,
      observations: [], lessons: [], screenshots: [],
    }))

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TRUNC-A1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const unitB = task.scenarios.find((s) => s.id === UNIT_B)
    expect(unitB).toBeDefined()
    expect(unitB.status).toBe('pass')
    expect(unitB.steps_pass).toBe(2)
  })
})

// Fix A1 (Task 2) — dispatch never selects an id the manifest does not own, even when
// it carries real executable content in test_progress.md (e.g. a hallucinated planner
// entry, or a stray unit lingering from a prior plan revision). Verifies the "mark-
// scenario-dispatched guard" concern from the plan holds transitively: dispatch
// eligibility (`isPendingOrError`) is keyed off `stagedTask.scenarios`, which is the
// SAME materialized (manifest-scoped) array the fold above builds — an id absent from
// it can never satisfy `statusById.has(id)`, so it can never be selected, without
// needing a second, separate guard at the dispatch call site itself.
const UNIT_GHOST = 'unit-ghost--not-in-manifest'

const GHOST_V2_PROGRESS_MD = `# Test Progress — GHOST-A1

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 2
- Completed: 0
- Failed: 0
- Blocked: 0
- Pending: 2

## Scenarios

<!-- unit: ${UNIT_A} -->
### ${UNIT_A} — Metric formatting authoring
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the report
2. [ ] Verify the metric

**Checks:**
(none)

<!-- unit: ${UNIT_GHOST} -->
### ${UNIT_GHOST} — Hallucinated unit
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open something that does not exist

**Checks:**
(none)
`

describe('runExecution — an id outside the manifest browser-unit set is never dispatched (fix A1, Task 2)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'a1-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('quarantines the ghost unit and dispatches only the real manifest unit, never the ghost', { timeout: 45000 }, () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeTruncationManifest()))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: 'GHOST-A1', headless: true }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
    writeFileSync(join(runDir, 'test_progress.md'), GHOST_V2_PROGRESS_MD)

    const t = defaultTask('GHOST-A1', '/plan.md', null, {})
    for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
      t.stages[k].status = 'completed'
    }
    t.scenarios = [{ id: UNIT_A, title: 'Metric formatting', priority: 'P1', status: 'pending' }]
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('GHOST-A1'), strategy_test_run_dir: '/tmp/no-strategy' }))

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'GHOST-A1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)

    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const spawnManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const dispatchedIds = (spawnManifest.requests || []).map((req) => req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID)
    expect(dispatchedIds).not.toContain(UNIT_GHOST)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.scenarios.some((s) => s.id === UNIT_GHOST)).toBe(false)
    const quarantined = JSON.parse(readFileSync(join(runDir, 'quarantined_scenarios.json'), 'utf8'))
    expect(quarantined.some((e) => e.id === UNIT_GHOST)).toBe(true)
  })
})

// Skipped-unit seeding fidelity (review follow-up, Task 2) — a v2 unit present in the
// RAW pre-partition parsed test_progress.md with `status: 'skipped'` is excluded from
// both `executable` and `empty` by partitionExecutableScenarios (skipped units are
// intentional and appear in neither set), so it is absent from `rebuiltScenarios`.
// Before this fix, materializeProjection blindly re-seeded such a "missing" unit as
// 'pending' — mislabeling an intentionally-skipped unit. After the fix, runExecution
// passes the raw parsed statuses through as `knownStatuses`, so the unit seeds with its
// true 'skipped' status instead.
const SKIP_UNIT_PROGRESS_MD = `# Test Progress — SKIP-A1

<!-- coverage_contract_version: 2 -->

## Scenarios

<!-- unit: ${UNIT_A} -->
### ${UNIT_A} — Metric formatting authoring
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the report
2. [ ] Verify the metric

**Checks:**
(none)

<!-- unit: ${UNIT_B} -->
### ${UNIT_B} — Metric formatting consumption
**Status:** ⏭️ Skipped
**Coverage depth:** secondary
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
(none)

**Checks:**
(none)
`

describe('runExecution — a v2 unit marked skipped in the raw parsed doc seeds "skipped", not "pending" (review follow-up, Task 2)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'sa1-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('seeds the excluded (skipped) unit with status "skipped" in task.json, not "pending"', { timeout: 45000 }, () => {
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeTruncationManifest()))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: 'SKIP-A1', headless: true }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
    writeFileSync(join(runDir, 'test_progress.md'), SKIP_UNIT_PROGRESS_MD)

    const t = defaultTask('SKIP-A1', '/plan.md', null, {})
    for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
      t.stages[k].status = 'completed'
    }
    // Both units already seeded (as the freeze-time seed would have done) — UNIT_B
    // starts out 'pending' here so the test proves the execution seam re-labels it.
    t.scenarios = [
      { id: UNIT_A, title: 'Metric formatting', priority: 'P1', status: 'pending' },
      { id: UNIT_B, title: 'Metric formatting', priority: 'P1', status: 'pending' },
    ]
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('SKIP-A1'), strategy_test_run_dir: '/tmp/no-strategy' }))

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'SKIP-A1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const unitB = task.scenarios.find((s) => s.id === UNIT_B)
    expect(unitB).toBeDefined()
    expect(unitB.status).toBe('skipped')
  })
})

// ── Task 5 (checklist 2, fix A4) — progress-header `ready:` flag reads DERIVED status ──
//
// The init-progress-file block (runExecution, when test_progress.md does not exist yet)
// used to compute `ready: entry.status === 'created' || !!entry.created` — trusting the
// cached, advisory legacy fields even when an entry ALSO carries authoritative
// `components[]` that disagree. isObjectEntryReady now derives from `components[]`
// (componentReadiness.mjs's deriveStatusFromComponents) whenever a non-empty array is
// present, ignoring the stale `status`/`created` claim entirely; a legacy entry with no
// components array at all still falls back to the old advisory check unchanged.
function componentRecord(componentId, status, overrides = {}) {
  return {
    component_id: componentId, verified_field: componentId, observed_value: 1,
    verified_at: '2026-07-01T00:00:00Z', status,
    ...(status !== 'unverified' ? { evidence_ref: `objects/${componentId}.png` } : {}),
    ...overrides,
  }
}

function setupObjectReadyRunDir(runDir, runId) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ url: 'https://example.com', user: 'test', project: runId, headless: true }))
  // NOTE: no test_progress.md written — this is the LEGACY_RESUME_NO_TEST_PROGRESS path
  // (task.scenarios already non-empty, so runExecution continues instead of hard-failing),
  // which is exactly the path whose init-progress-file block builds `ready:` off
  // objects_to_create.json below.
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
    standalone_files: [],
    strategy_objects: [
      // Stale legacy fields say "not created" — but every component is verified ready,
      // so the DERIVED status is 'created' and must win: ready: true.
      {
        name: 'obj-derived-ready', status: 'pending', created: false,
        components: [componentRecord('grid', 'ready'), componentRecord('toolbar', 'ready')],
      },
      // Stale legacy fields say "created: true" / status 'created' — but one component
      // never verified, so the DERIVED status is only 'partial': ready: false, the legacy
      // claim must NOT win.
      {
        name: 'obj-derived-not-ready', status: 'created', created: true,
        components: [componentRecord('grid', 'ready'), componentRecord('toolbar', 'failed')],
      },
    ],
  }))

  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = [{ id: 'scenario-01', title: 'Solo', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0 }]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
}

describe('runExecution — progress-header `ready:` flag derivation (Task 5, fix A4)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'read-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('the freshly-initialized test_progress.md reports Created/Pending off DERIVED component status, not the stale legacy fields', { timeout: 45000 }, () => {
    setupObjectReadyRunDir(runDir, 'READY-DERIVE-1')
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'READY-DERIVE-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)

    const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
    // All-ready components -> derived 'created' -> "Created", even though legacy status/
    // created both claimed otherwise.
    expect(md).toMatch(/\|\s*obj-derived-ready\s*\|[^|]*\|\s*Created\s*\|/)
    // One failed component -> derived 'partial' -> "Pending", even though legacy status
    // claimed 'created' / created: true.
    expect(md).toMatch(/\|\s*obj-derived-not-ready\s*\|[^|]*\|\s*Pending\s*\|/)
  })
})
