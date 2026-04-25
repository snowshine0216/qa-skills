import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/runStage.mjs')

function setupReadyForFinalReport(runDir, runId = 'FR-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  t.scenarios = [
    { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
    { id: 'scenario-02', title: 'B', priority: 'P2', status: 'fail', steps_total: 3, steps_pass: 1 },
  ]
  for (const k of Object.keys(t.stages)) t.stages[k].status = 'completed'
  t.stages.final_report.status = 'pending'
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  const run = { ...defaultRun(runId), strategy_test_run_dir: '/runs/strategy/test-1' }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'lessons_learned.md'), '# lessons')
  writeFileSync(join(runDir, 'scenario_result_scenario-01.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2 }))
  writeFileSync(join(runDir, 'scenario_result_scenario-02.json'),
    JSON.stringify({ scenario_id: 'scenario-02', status: 'fail', steps_total: 3, steps_pass: 1 }))
}

describe('runStage — final_report', () => {
  it('emits SPAWN_MANIFEST when stage pending', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-emit-'))
    try {
      setupReadyForFinalReport(runDir)
      const r = spawnSync(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/^SPAWN_MANIFEST: /m)
      expect(existsSync(join(runDir, 'spawn_manifest_final_report.json'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('on resume, marks completed when final_report.md exists', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'fr-resume-'))
    try {
      setupReadyForFinalReport(runDir)
      // Pre-mark in_progress + drop the final_report.md (simulating subagent completion)
      const t = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      t.stages.final_report.status = 'in_progress'
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'final_report.md'), '# QA Run Report — FR-1\n\n## Summary\n- Total: 2')

      const r = spawnSync(process.execPath, [RUNSTAGE, 'final_report', runDir], {
        env: { ...process.env, RUN_ID: 'FR-1' }, encoding: 'utf8', timeout: 15000,
      })
      expect(r.status).toBe(0)
      const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(saved.stages.final_report.status).toBe('completed')
      expect(saved.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
