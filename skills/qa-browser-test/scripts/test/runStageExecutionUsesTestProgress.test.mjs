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

describe('runExecution — uses test_progress.md as the canonical source', () => {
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
})
