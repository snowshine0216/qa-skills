import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

describe('runExecution — step tick + status summary', () => {
  it('after consuming a scenario_result with status=pass, marks all that scenario\'s [ ] as [x] and updates Status Summary', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runexec-tick-'))
    try {
      // Build minimal task + run already past dep-classification + test-plan
      const t = defaultTask('TICK-1', '/plan.md', { library: { urls: { default: 'http://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
      t.scenarios = [{ id: 'scenario-01', title: 'T', priority: 'P1', status: 'pending', steps_total: 3, steps_pass: 0 }]
      t.stages.init.status = 'completed'
      t.stages.dependency_classification.status = 'completed'
      t.stages.test_plan.status = 'completed'
      t.stages.review.status = 'completed'
      t.stages.user_plan_approval.status = 'completed'
      t.stages.object_creation.status = 'skipped'
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('TICK-1'), strategy_test_run_dir: '/tmp/st-stub' }))
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
        `## Category\n### scenario-01 — T (P1)\n- Step: do x\n`)
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: t.envs, project: 'TICK-1', headless: true }))
      writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
      writeFileSync(join(runDir, 'test_progress.md'),
        `# Test Progress — TICK-1\n\n## Status Summary\n- Total: 1\n- Completed: 0\n- Failed: 0\n- Pending: 1\n\n## Scenarios\n\n### scenario-01 — T (P1)\n**Status:** ⏳ Pending\n\n**Steps:**\n1. [ ] do x\n2. [ ] do y\n3. [ ] do z\n\n**Expected:** ok\n`)
      // Per-unit rework: result + meta live under scenarios/<id>/.
      mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
      writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
        JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 3, steps_pass: 3, lessons: [], observations: [] }))
      writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'meta.json'),
        JSON.stringify({ scenario_id: 'scenario-01', wiki_articles: 0, lessons_in: 0, lessons_out: 0, agent_name: 'qa-scenario-executor', agent_runtime: 'claude', fallback_used: false }))

      const r = spawnSync(process.execPath, [RUNSTAGE, 'execution', runDir], {
        env: { ...process.env, RUN_ID: 'TICK-1', QA_BROWSER_HEADLESS: 'true' },
        encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
      expect(md).toMatch(/1\. \[x\] do x/)
      expect(md).toMatch(/2\. \[x\] do y/)
      expect(md).toMatch(/3\. \[x\] do z/)
      expect(md).toMatch(/^- Completed: 1$/m)
      expect(md).toMatch(/^- Pending: 0$/m)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
