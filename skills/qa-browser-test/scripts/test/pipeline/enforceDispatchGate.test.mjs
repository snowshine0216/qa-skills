// Task 7 Fix Round 1 — Finding 1 (Important): the enforce-mode designed gate.
//
// Live behavior BEFORE this fix: mode=enforce + a valid digest-matching sidecar made
// generateCoverageExecutionManifest write the frozen v3 manifest, then runTestPlan
// treated the non-null coverageManifest exactly like a v2 manifest and called
// runProgressPlanningStage -> initializeProgressStore -> requireCoverageManifest,
// which throws a MISLEADING v2-shaped error ("no coverage-contract v2 manifest
// available") because that gate only ever recognizes coverage_contract_version === 2.
//
// This drives the REAL `test_plan` stage (subprocess — mocks don't cross process
// boundaries, and the whole point is proving what actually happens on disk) against a
// v3 sidecar under enforce, and asserts:
//   1. the run fails with the accurate DESIGNED gate message, not the misleading v2 one
//   2. the v3 manifest is on disk (freshly generated + frozen — the gate fires AFTER
//      generation, never blocking it)
//   3. no progress store (test_progress/ canonical dir or legacy test_progress.md) was
//      ever created — the gate fires BEFORE initializeProgressStore is reachable.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../../lib/run-context/workflowState.mjs'
import { V3_ENFORCE_DISPATCH_GATE_MESSAGE } from '../../lib/coverage-contract/executionContractV3.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const NODE = process.execPath

const PLAN_TEXT = '# BCIN-9999 — QA Plan (final)\n\nNo Iterates: members — v3 comes from the sidecar.\n'
const PLAN_SHA = createHash('sha256').update(PLAN_TEXT).digest('hex')

function campaign(n) {
  return {
    id: `campaign_${String(n).padStart(8, '0')}`, display_id: `CMP-${n}`, priority: 'P0',
    risk_refs: [], fixture: 'RPT_Fixture_A', fixture_binding: 'bound', setup_ref: null,
    route: 'browser', status: 'pending', scenario_titles: [`Scenario ${n}`],
    required_initial_state: [], state_mutations: [],
    reset_strategy: { kind: 'none', evidence_ref: null },
    idempotent: true, depends_on: [], must_run_in_order: false,
    master: {
      surface: 'Library-Report', mode: 'authoring', selection_reason: 'evidence-named surface',
      rejected_coordinates: [],
    },
    canaries: [], checks: [{
      id: `check_${String(n).padStart(8, '0')}`, display_id: `CHK-${n}`,
      action_kind: 'ui', oracle_kind: 'state', action: `perform action ${n}`, oracle: `observe result ${n}`,
      values: [{ dimension: 'data-type', executed: 'Number', claims: ['BigDecimal'] }],
    }],
  }
}

function contractFixture(campaigns) {
  return {
    execution_contract_schema_version: 1, browser_coverage_contract_version: 3,
    feature_id: 'BCIN-9999', plan_sha256: PLAN_SHA,
    knowledge_feedback: [], campaigns, manual_gates: [], deferred_coverage: [], id_migrations: [],
  }
}

function seedEnforceRunDir(runId) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-enforce-gate-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_TEXT)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'CC-ENFORCE-GATE', envs: {} }))
  writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contractFixture([campaign(1)])))

  const baseTask = defaultTask(runId, '', null, {})
  const task = {
    ...baseTask,
    status: 'in_progress',
    stages: { ...baseTask.stages, init: { status: 'completed', started_at: null, completed_at: null } },
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy-enforce-gate' }))
  return runDir
}

function runTestPlanStage(runDir, mode) {
  return spawnSync(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], {
    env: { ...process.env, QA_EXECUTION_CONTRACT_MODE: mode },
    encoding: 'utf8', timeout: 15000,
  })
}

describe('runStage test_plan — enforce-mode designed gate (Task 7 Fix Round 1, Finding 1)', () => {
  it('stops with the designed enforce-gate error BEFORE the misleading v2 progressStore error, with the v3 manifest on disk and no progress store initialized', () => {
    const runDir = seedEnforceRunDir('CC-ENFORCE-GATE')
    try {
      const result = runTestPlanStage(runDir, 'enforce')

      expect(result.status).not.toBe(0)
      const stderr = result.stderr || ''
      expect(stderr).toContain(V3_ENFORCE_DISPATCH_GATE_MESSAGE)
      expect(stderr).not.toMatch(/no coverage-contract v2 manifest available/)

      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.coverage_contract_version).toBe(3)

      // No progress store was ever initialized — the gate fired before
      // initializeProgressStore was reachable.
      expect(existsSync(join(runDir, 'test_progress'))).toBe(false)
      expect(existsSync(join(runDir, 'test_progress.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
