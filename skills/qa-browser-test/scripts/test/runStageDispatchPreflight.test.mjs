// Subprocess integration proof for the dispatch preflight (item 6).
//
// manifestPreflight.test.mjs covers the assert as a pure function; this file proves
// runStage itself refuses to dispatch when a prompt-referenced credential is absent.
// test-setup/dispatch-credentials.mjs supplies placeholders for the rest of the suite
// (standing in for run.sh), so this file deletes them explicitly — otherwise the setup
// file would hide whether the gate is wired in at all.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

const TEST_PROGRESS = `# Test Progress — PRE-1

## Scenarios

### scenario-01 — Alpha (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open A

**Expected:** ok
**Notes:** none
`

function setup(runDir, runId = 'PRE-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = [
    { id: 'scenario-01', title: 'Alpha', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0 },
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

// Strip the placeholders the global setup injects, so the subprocess sees a genuinely
// credential-less environment.
function envWithout(...names) {
  const env = { ...process.env, RUN_ID: 'PRE-1' }
  for (const n of names) delete env[n]
  return env
}

function runExec(runDir, env) {
  return spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
    env, encoding: 'utf8', timeout: 15000,
  })
}

describe('runExecution — dispatch preflight (item 6)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-pre-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('dispatches normally when the credentials are present (control)', () => {
    setup(runDir)
    const r = runExec(runDir, { ...process.env, RUN_ID: 'PRE-1' })
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
  })

  it('refuses to dispatch when a prompt-referenced credential is missing', () => {
    setup(runDir)
    const r = runExec(runDir, envWithout('QA_LIBRARY_DEFAULT_PASS'))
    expect(r.stdout).not.toMatch(/SPAWN_MANIFEST/)
    expect(`${r.stdout}${r.stderr}`).toMatch(/QA_LIBRARY_DEFAULT_PASS/)
    expect(r.status).not.toBe(0)
  })

  it('names every missing credential, not just the first', () => {
    setup(runDir)
    const r = runExec(runDir, envWithout('QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS'))
    const out = `${r.stdout}${r.stderr}`
    expect(out).toMatch(/QA_LIBRARY_DEFAULT_USER/)
    expect(out).toMatch(/QA_LIBRARY_DEFAULT_PASS/)
  })

  it('fails before writing the manifest — no lane is ever spawned', () => {
    setup(runDir)
    runExec(runDir, envWithout('QA_LIBRARY_DEFAULT_PASS'))
    expect(existsSync(join(runDir, 'spawn_manifest_exec_batch.json'))).toBe(false)
    expect(existsSync(join(runDir, 'spawn_manifest_exec_scenario-01.json'))).toBe(false)
  })
})
