import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'
import { deriveSessionName, deriveLaneSessionName } from '../lib/browser-session/sessionName.mjs'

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
  const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
    env: { ...process.env, RUN_ID: 'PAR-1', ...env }, encoding: 'utf8', timeout: 15000,
  })
  expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
  const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
  return { r, manifestPath, manifest: JSON.parse(readFileSync(manifestPath, 'utf8')) }
}

describe('runExecution — parallel lane batching (default 5)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-par-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('default (lanes unset → 5): emits one batch manifest with one lane-pinned request per scenario', () => {
    setup(runDir)
    const { manifestPath, manifest } = runExec(runDir, { QA_BROWSER_LANES: '' })
    expect(basename(manifestPath)).toBe('spawn_manifest_exec_batch.json')
    expect(manifest.parallel).toBe(true)
    // Default cap is 5, but a 2-scenario batch provisions only 2 lanes (no idle browsers).
    expect(manifest.lane_count).toBe(2)
    expect(manifest.lane_sessions).toEqual([deriveLaneSessionName(runDir, 1), deriveLaneSessionName(runDir, 2)])
    expect(manifest.requests).toHaveLength(2)

    expect(manifest.requests[0].openclaw.env.QA_BROWSER_PW_SESSION).toBe(deriveLaneSessionName(runDir, 1))
    expect(manifest.requests[1].openclaw.env.QA_BROWSER_PW_SESSION).toBe(deriveLaneSessionName(runDir, 2))

    expect(manifest.requests[0]).toMatchObject({ scenario_id: 'scenario-01', generation: 1, parallel: true })
    expect(manifest.requests[0].openclaw.args.output_file).toMatch(/scenarios\/scenario-01\/attempts\/1\/result\.json$/)
  })

  it('QA_BROWSER_LANES=1: byte-identical serial path — one request, canonical session + container', () => {
    setup(runDir)
    const { manifestPath, manifest } = runExec(runDir, { QA_BROWSER_LANES: '1' })
    expect(basename(manifestPath)).toBe('spawn_manifest_exec_scenario-01.json')
    expect(manifest.parallel).toBeUndefined()
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].openclaw.env.QA_BROWSER_PW_SESSION).toBe(deriveSessionName(runDir))
    expect(manifest.requests[0].openclaw.args.output_file).toBe(join(runDir, 'scenarios', 'scenario-01', 'result.json'))
  })

  it('QA_BROWSER_PARALLEL=false overrides lanes → serial single dispatch', () => {
    setup(runDir)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '5', QA_BROWSER_PARALLEL: 'false' })
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.parallel).toBeUndefined()
  })

  it('caps a batch at the lane count (6 eligible, default 5 → 5 lane-pinned requests)', () => {
    setupN(runDir, 6)
    const { manifest } = runExec(runDir, { QA_BROWSER_LANES: '' })
    expect(manifest.lane_count).toBe(5)
    expect(manifest.requests).toHaveLength(5)
    expect(manifest.requests.map(r => r.openclaw.env.QA_BROWSER_PW_SESSION))
      .toEqual([1, 2, 3, 4, 5].map(k => deriveLaneSessionName(runDir, k)))
  })
})
