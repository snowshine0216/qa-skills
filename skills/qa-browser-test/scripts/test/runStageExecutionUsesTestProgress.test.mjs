import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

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

// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
describe.skip('runExecution — uses test_progress.md as the canonical source', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-tp-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits a manifest for scenario-01 with all 7 steps from test_progress.md', () => {
    setup(runDir)
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const prompt = manifest.requests[0].openclaw.args.task
    expect(prompt).toContain('Login Smoke')
    expect(prompt).not.toContain('WRONG TITLE')
    const stepCount = (prompt.match(/^\d+\. Action:/gm) || []).length
    expect(stepCount).toBe(7)
  })

  it('hard-fails Stage 6 when test_progress.md is absent and no scenario state exists', () => {
    setup(runDir)
    rmSync(join(runDir, 'test_progress.md'))
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/test_progress.md is missing/i)
  })

  it('preserves steps_pass/lessons_captured/screenshots for terminal scenarios on re-parse', () => {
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

    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'TP-1' }, encoding: 'utf8', timeout: 15000,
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
