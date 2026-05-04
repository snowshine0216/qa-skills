import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'
import { createStrategyTestRepoFixture } from './testHelpers.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
describe.skip('runStage — RECONCILE_PROGRESS lifts skipped → pending', () => {
  it('re-runs knowledge_save when previously skipped', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'lift-skipped-'))
    const { repoRoot, runsRoot } = createStrategyTestRepoFixture()
    try {
      const t = defaultTask('LIFT-1', '/p', null, {})
      for (const k of Object.keys(t.stages)) t.stages[k].status = 'completed'
      t.stages.knowledge_save.status = 'skipped'
      t.stages.knowledge_save.skipped_reason = 'old policy violation'
      t.stages.final_report.status = 'pending'
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('LIFT-1'), strategy_test_run_dir: '/tmp/st-stub' }))

      const r = spawnSync(process.execPath, [RUNSTAGE, 'knowledge_save', runDir], {
        env: {
          ...process.env,
          RUN_ID: 'LIFT-1',
          RECONCILE_PROGRESS: '1',
          QA_STRATEGY_TEST_REPO_ROOT: repoRoot,
          QA_STRATEGY_TEST_RUNS_ROOT: runsRoot,
        },
        encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      // After lift + run, knowledge_save lands in 'skipped' again with new reason or 'completed'.
      const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(saved.stages.knowledge_save.skipped_reason || '').not.toBe('old policy violation')
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
      rmSync(runsRoot, { recursive: true, force: true })
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
