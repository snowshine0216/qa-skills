import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function setupLegacyRun(runDir, runId = 'LR-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = [
    { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 3, steps_pass: 3, steps: [{ action: 'x' }] },
    { id: 'scenario-02', title: 'B', priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0, steps: [{ action: 'y' }] },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  // Per-unit rework: result lives under scenarios/<id>/result.json.
  mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3 }))
  // No test_progress.md, no qa_plan_input.md
}

describe('runExecution — legacy resume without test_progress.md', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'lega-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('continues from task.scenarios state, emits LEGACY_RESUME warning, dispatches the next pending scenario', { timeout: 45000 }, () => {
    setupLegacyRun(runDir)
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'LR-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.stderr).toMatch(/LEGACY_RESUME_NO_TEST_PROGRESS/)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.args.task).toContain('B')
  })
})

// ── Task 3 (fix A2, part 1) — fail closed on v2 identity without a frozen ───
// coverage_execution_manifest.json, checked at runExecution's entry — BEFORE
// reconcileProgress (the first v2 mutation) or any execution-stage-specific
// task.json rebuild ever runs. See lib/coverage-contract/v2ManifestGuard.mjs.
//
// task.json byte-for-byte equality is NOT asserted here: the ambient
// pre-stage `reconcileFromDisk` step (lib/unit-commit/reconciler.mjs) runs
// for every stage invocation regardless of this guard (and regardless of
// v1/v2) and unconditionally rewrites task.json with a fresh `updated_at` and
// re-pretty-printed formatting whenever the file exists — a pre-existing
// behavior wholly orthogonal to this fix. What this guard actually owns is
// asserted instead: the `scenarios` array content is unchanged (no
// execution-stage materialization/rebuild ran), and test_progress.md — which
// IS byte-identical, since the guard fires before reconcileProgress ever
// touches it — never changes.
function baseCompletedTask(runId, scenarios) {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = scenarios
  return t
}

function writeCommonGuardRunFiles(runDir, runId) {
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
}

describe('runExecution — fails closed on v2 identity without a frozen manifest (fix A2, Task 3)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'v2gu-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('throws V2_MANIFEST_REQUIRED before any v2 mutation when test_progress.md carries the v2 marker and coverage_execution_manifest.json is absent', { timeout: 45000 }, () => {
    const runId = 'V2G-1'
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(baseCompletedTask(runId, [])))
    writeCommonGuardRunFiles(runDir, runId)
    const progressMd = `# Test Progress — ${runId}

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Pending: 1

## Scenarios

### scenario-04--Library-Report--authoring — Title
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the fixture

**Checks:**
(none)
`
    writeFileSync(join(runDir, 'test_progress.md'), progressMd)
    // Deliberately: no coverage_execution_manifest.json.

    const taskBefore = readFileSync(join(runDir, 'task.json'), 'utf8')
    const progressBefore = readFileSync(join(runDir, 'test_progress.md'), 'utf8')

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: runId }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/V2_MANIFEST_REQUIRED/)
    expect(r.stderr).toMatch(/regenerat/i)

    expect(readFileSync(join(runDir, 'test_progress.md'), 'utf8')).toBe(progressBefore)
    const scenariosBefore = JSON.parse(taskBefore).scenarios
    const scenariosAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).scenarios
    expect(scenariosAfter).toEqual(scenariosBefore)
  })

  it('throws V2_MANIFEST_REQUIRED before any v2 mutation when a v2-shaped scenario id is already tracked in task.json — even with no test_progress.md at all', { timeout: 45000 }, () => {
    const runId = 'V2G-2'
    const scenarios = [
      { id: 'scenario-04--Library-Report--authoring', title: 'A', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, steps: [{ action: 'x' }] },
    ]
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(baseCompletedTask(runId, scenarios)))
    writeCommonGuardRunFiles(runDir, runId)
    // Deliberately: no test_progress.md, no coverage_execution_manifest.json — the
    // only v2 signal here is the v2-shaped id already tracked in task.json.

    const taskBefore = readFileSync(join(runDir, 'task.json'), 'utf8')

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: runId }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/V2_MANIFEST_REQUIRED/)

    const scenariosBefore = JSON.parse(taskBefore).scenarios
    const scenariosAfter = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).scenarios
    expect(scenariosAfter).toEqual(scenariosBefore)
  })

  // Review follow-up (fix A2, Task 3 review) — corrupt-manifest asymmetry: the
  // guard must fail closed identically whether coverage_execution_manifest.json
  // is ABSENT, present but CORRUPT JSON, or present but STRUCTURALLY INVALID
  // (empty execution_units) — mirroring the equivalent progressReconciler.mjs
  // and unit-commit/reconciler.mjs tests for the same three shapes.
  it('throws V2_MANIFEST_REQUIRED when coverage_execution_manifest.json exists but is corrupt JSON', { timeout: 45000 }, () => {
    const runId = 'V2G-CORRUPT'
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(baseCompletedTask(runId, [])))
    writeCommonGuardRunFiles(runDir, runId)
    const progressMd = `# Test Progress — ${runId}

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Pending: 1

## Scenarios

### scenario-04--Library-Report--authoring — Title
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the fixture

**Checks:**
(none)
`
    writeFileSync(join(runDir, 'test_progress.md'), progressMd)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), '{ not valid json ]')

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: runId }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/V2_MANIFEST_REQUIRED/)
  })

  it('throws V2_MANIFEST_REQUIRED when coverage_execution_manifest.json is structurally invalid (empty execution_units)', { timeout: 45000 }, () => {
    const runId = 'V2G-EMPTY'
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(baseCompletedTask(runId, [])))
    writeCommonGuardRunFiles(runDir, runId)
    const progressMd = `# Test Progress — ${runId}

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Pending: 1

## Scenarios

### scenario-04--Library-Report--authoring — Title
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the fixture

**Checks:**
(none)
`
    writeFileSync(join(runDir, 'test_progress.md'), progressMd)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 2, source_scenarios: [], execution_units: [], checks: [], dependencies: [],
    }))

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: runId }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/V2_MANIFEST_REQUIRED/)
  })

  it('does NOT throw for a true v1 run (plain scenario-NN ids, no marker) — the existing legacy-resume test above stays green', { timeout: 45000 }, () => {
    // Regression pin, restated explicitly here alongside the new v2 guard tests:
    // hasV2Signal must be false for the exact fixture setupLegacyRun builds, so
    // buildTypedDependencies/the v2 guard are never reached for a v1 run.
    setupLegacyRun(runDir, 'V2G-3')
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'V2G-3' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.stderr).not.toMatch(/V2_MANIFEST_REQUIRED/)
    expect(r.stderr).toMatch(/LEGACY_RESUME_NO_TEST_PROGRESS/)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
  })
})
