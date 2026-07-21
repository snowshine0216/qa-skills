import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'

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
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-legacy-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('continues from task.scenarios state, emits LEGACY_RESUME warning, dispatches the next pending scenario', () => {
    setupLegacyRun(runDir)
    const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'LR-1' }, encoding: 'utf8', timeout: 15000,
    })
    expect(r.stderr).toMatch(/LEGACY_RESUME_NO_TEST_PROGRESS/)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.args.task).toContain('B')
  })
})
