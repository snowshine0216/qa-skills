import { describe, it, expect } from 'vitest'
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

describe('runExecution — step tick + status summary', () => {
  it('after consuming a scenario_result with status=pass, marks all that scenario\'s [ ] as [x] and updates Status Summary', { timeout: 45000 }, () => {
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

      const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
        env: { ...process.env, RUN_ID: 'TICK-1', QA_BROWSER_HEADLESS: 'true' },
        encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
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

// ── Task 17 — sharded (v2) runtime unit status + Setup-glyph tick ──────────
//
// Same proof as the v1 test above ("consuming a scenario_result ticks
// checkboxes and updates status"), driven against a canonical (sharded)
// progress store instead of a legacy monolith: the result must land through
// mutateProgressUnit into the unit's OWN shard, never a whole-file write, and
// the unit's **Status:** line (runtime-owned) must reflect the result too —
// unlike v1's live path, which only ever ticks step boxes (see pipeline/executionStage.mjs).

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

describe('runExecution — sharded (v2) unit status + Setup glyph tick (Task 17)', () => {
  it('after consuming a scenario_result with status=pass, ticks the unit\'s Setup box and Status line in its owning shard only', { timeout: 45000 }, async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runexec-shard-tick-'))
    try {
      writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(makeV2CoverageManifest()))
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: 'TICK-SHARD-1', headless: true }))
      writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
      await initializeProgressStore(runDir, {})

      const t = defaultTask('TICK-SHARD-1', '/plan.md', { library: { urls: { default: 'http://x' }, users: { default: { user: 'u', pass_env: 'P' } } } }, { headless: true })
      for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
        t.stages[k].status = 'completed'
      }
      t.scenarios = []
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('TICK-SHARD-1'), strategy_test_run_dir: '/tmp/st-stub' }))

      mkdirSync(join(runDir, 'scenarios', V2_UNIT_ID), { recursive: true })
      writeFileSync(join(runDir, 'scenarios', V2_UNIT_ID, 'result.json'),
        JSON.stringify({ scenario_id: V2_UNIT_ID, status: 'pass', steps_total: 1, steps_pass: 1, lessons: [], observations: [] }))
      writeFileSync(join(runDir, 'scenarios', V2_UNIT_ID, 'meta.json'),
        JSON.stringify({ scenario_id: V2_UNIT_ID, wiki_articles: 0, lessons_in: 0, lessons_out: 0, agent_name: 'qa-scenario-executor', agent_runtime: 'claude', fallback_used: false }))

      const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
        env: { ...process.env, RUN_ID: 'TICK-SHARD-1', QA_BROWSER_HEADLESS: 'true' },
        encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      })
      expect(r.status).toBe(0)

      // No whole-file (or legacy-monolith) write ever happened — only the
      // owning shard changed, through the canonical directory.
      expect(existsSync(join(runDir, 'test_progress.md'))).toBe(false)
      const manifest = JSON.parse(readFileSync(join(runDir, 'test_progress', 'manifest.json'), 'utf8'))
      const shardId = manifest.shards.find((s) => s.unit_ids.includes(V2_UNIT_ID)).id
      const shard = readFileSync(join(runDir, 'test_progress', 'shards', `${shardId}.md`), 'utf8')
      expect(shard).toMatch(/\*\*Status:\*\* ✅ Pass/)
      expect(shard).toMatch(/1\. \[x\] </)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
