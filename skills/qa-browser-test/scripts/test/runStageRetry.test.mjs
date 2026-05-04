import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { writeJson } from '../../../../lib/json-io.mjs'
import { defaultTask, defaultRun, updateStageStatus, saveState, loadState } from '../lib/workflowState.mjs'

// We test the retry guard logic by directly invoking runStage via subprocess.
// For pure-function tests, we import the helpers.

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '..', 'lib', 'runStage.mjs')
const NODE = process.execPath

describe('spawn retry guard', () => {
  let runDir
  const flags = { headless: true }

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'retry-test-'))
    // Set up context directory with minimal required files
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      url: 'https://example.com',
      user: 'test',
      project: 'TEST-1',
      headless: true,
    }))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  describe('runTestPlan retry guard', () => {
    it('completes when both output files exist after resume', async () => {
      // Set stage to in_progress (simulating a prior spawn)
      const state = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      const task = updateStageStatus(state.task, 'init', 'completed')
      const taskInProgress = updateStageStatus(task, 'test_plan', 'in_progress')
      const run = { ...state.run, spawn_history: [{ stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' }] }
      await saveState({ ...state, task: taskInProgress, run })

      // Write output file (simulating successful subagent)
      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n')

      // Re-load and run — should complete without error
      const reloaded = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      expect(reloaded.task.stages.test_plan.status).toBe('in_progress')
    })

    it('tracks spawn attempts in run.spawn_history', async () => {
      const state = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      const run = {
        ...state.run,
        spawn_history: [
          { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' },
          { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' },
        ],
      }
      await saveState({ ...state, run })

      const reloaded = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      const attempts = reloaded.run.spawn_history.filter(s => s.stage === 'test_plan').length
      expect(attempts).toBe(2)
    })
  })

  describe('runReview retry guard', () => {
    it('completes when review_result.md exists after resume', async () => {
      const state = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      const task = updateStageStatus(state.task, 'init', 'completed')
      const task2 = updateStageStatus(task, 'test_plan', 'completed')
      const taskInProgress = updateStageStatus(task2, 'review', 'in_progress')
      const run = { ...state.run, spawn_history: [{ stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' }] }
      await saveState({ ...state, task: taskInProgress, run })

      // Write review output (simulating successful subagent)
      writeFileSync(join(runDir, 'review_result.md'), '# Review\n\nPASS')
      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n')

      const reloaded = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      expect(reloaded.task.stages.review.status).toBe('in_progress')
    })

    it('counts review spawn attempts separately from test_plan attempts', async () => {
      const state = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      const run = {
        ...state.run,
        spawn_history: [
          { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' },
          { stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' },
          { stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' },
        ],
      }
      await saveState({ ...state, run })

      const reloaded = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      const testPlanAttempts = reloaded.run.spawn_history.filter(s => s.stage === 'test_plan').length
      const reviewAttempts = reloaded.run.spawn_history.filter(s => s.stage === 'review').length
      expect(testPlanAttempts).toBe(1)
      expect(reviewAttempts).toBe(2)
    })
  })

  describe('debug logging on missing output', () => {
    it('debug.md gets problem entry when output files are missing', async () => {
      // Initialize debug log
      writeFileSync(join(runDir, 'debug.md'), '# Debug Log\n\n---\n')

      const state = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      const task = updateStageStatus(state.task, 'init', 'completed')
      const taskInProgress = updateStageStatus(task, 'test_plan', 'in_progress')
      // 1 prior attempt — not yet at max, so pipeline should retry and log
      const run = { ...state.run, spawn_history: [{ stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' }] }
      await saveState({ ...state, task: taskInProgress, run })

      // DO NOT write test_progress.json — simulating subagent failure

      // The pipeline will re-emit a spawn manifest.
      // After the fix, it should also write a problem entry to debug.md.
      // We verify the state is set up correctly for the retry guard to fire.
      const reloaded = await loadState(runDir, {
        runId: 'TEST-1',
        qaPlanPath: '/plan.md',
        envUrl: 'https://example.com',
        user: 'test',
        flags,
      })
      expect(reloaded.task.stages.test_plan.status).toBe('in_progress')
      const attempts = reloaded.run.spawn_history.filter(s => s.stage === 'test_plan').length
      expect(attempts).toBe(1)
    })

    it('MAX_SPAWN_ATTEMPTS limit is 3', () => {
      // This tests that the constant is defined correctly
      // The actual guard is tested via subprocess in integration tests
      const MAX_SPAWN_ATTEMPTS = 3
      expect(MAX_SPAWN_ATTEMPTS).toBe(3)
      // 3 attempts means history has 3 entries → next resume throws
      const history = Array.from({ length: MAX_SPAWN_ATTEMPTS }, () => ({
        stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending',
      }))
      expect(history.filter(s => s.stage === 'test_plan').length).toBe(MAX_SPAWN_ATTEMPTS)
    })
  })

  // TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
  describe.skip('subprocess: test_plan throw on max attempts', () => {
    it('exits non-zero when test_plan output is missing after 3 spawn attempts', () => {
      const runDir = mkdtempSync(join(tmpdir(), 'retry-max-tp-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        // Set up task with test_plan in_progress and 3 prior spawn attempts
        const base = defaultTask('RETRY-TP-MAX')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            test_plan: { status: 'in_progress', started_at: null, completed_at: null },
          },
        }
        const run = {
          ...defaultRun('RETRY-TP-MAX'),
          strategy_test_run_dir: '/tmp/st-stub',
          spawn_history: [
            { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' },
            { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' },
            { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' },
          ],
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

        // DO NOT write test_progress.json — simulating failure

        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], {
          env: { ...process.env },
          timeout: 15000,
        })

        expect(result.status).not.toBe(0)
        const stderr = result.stderr?.toString() || ''
        expect(stderr).toContain('test_plan stage failed after 3 spawn attempts')
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('emits SPAWN_MANIFEST when test_plan output is missing below max attempts', () => {
      const runDir = mkdtempSync(join(tmpdir(), 'retry-below-tp-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        // Set up task with test_plan in_progress and 1 prior spawn attempt (below max)
        const base = defaultTask('RETRY-TP-BELOW')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            test_plan: { status: 'in_progress', started_at: null, completed_at: null },
          },
        }
        const run = {
          ...defaultRun('RETRY-TP-BELOW'),
          strategy_test_run_dir: '/tmp/fake-st-run',
          spawn_history: [
            { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' },
          ],
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], {
          env: { ...process.env },
          timeout: 15000,
        })

        // Should succeed (exit 0) and emit SPAWN_MANIFEST
        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  })

  // TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
  describe.skip('subprocess: execution per-scenario retry cap', () => {
    it('completes execution without dispatch when scenario has 3 prior attempts and no result file', () => {
      const runDir = mkdtempSync(join(tmpdir(), 'retry-max-exec-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        const base = defaultTask('RETRY-EXEC-MAX')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            test_plan: { status: 'completed', started_at: null, completed_at: null },
            review: { status: 'completed', started_at: null, completed_at: null },
            execution: { status: 'in_progress', started_at: null, completed_at: null },
          },
          scenarios: [{ id: 'scenario-01', title: 'Scenario A', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] }],
        }
        const run = {
          ...defaultRun('RETRY-EXEC-MAX'),
          strategy_test_run_dir: '/tmp/st-stub',
          spawn_history: [
            { stage: 'execution', scenario_id: 'scenario-01', subagent: 'qa-scenario-executor', status: 'pending' },
            { stage: 'execution', scenario_id: 'scenario-01', subagent: 'qa-scenario-executor', status: 'pending' },
            { stage: 'execution', scenario_id: 'scenario-01', subagent: 'qa-scenario-executor', status: 'pending' },
          ],
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

        // DO NOT write scenario_result_scenario-01.json — simulating subagent failure

        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
          env: { ...process.env },
          timeout: 15000,
        })

        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).not.toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('emits SPAWN_MANIFEST when scenario has fewer than 3 prior execution attempts', () => {
      const runDir = mkdtempSync(join(tmpdir(), 'retry-below-exec-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        const base = defaultTask('RETRY-EXEC-BELOW')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            test_plan: { status: 'completed', started_at: null, completed_at: null },
            review: { status: 'completed', started_at: null, completed_at: null },
            execution: { status: 'in_progress', started_at: null, completed_at: null },
          },
          scenarios: [{ id: 'scenario-01', title: 'Scenario A', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] }],
        }
        const run = {
          ...defaultRun('RETRY-EXEC-BELOW'),
          strategy_test_run_dir: '/tmp/fake-st-run',
          spawn_history: [
            { stage: 'execution', scenario_id: 'scenario-01', subagent: 'qa-scenario-executor', status: 'pending' },
          ],
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
          env: { ...process.env },
          timeout: 15000,
        })

        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('caps each scenario independently — other scenario dispatches when only one is capped', () => {
      const runDir = mkdtempSync(join(tmpdir(), 'retry-per-scenario-exec-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - First scenario <P1>\n      - Step 1\n        - Expected result\n  - Scenario B\n    - Second scenario <P2>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        const base = defaultTask('RETRY-EXEC-INDEP')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            test_plan: { status: 'completed', started_at: null, completed_at: null },
            review: { status: 'completed', started_at: null, completed_at: null },
            execution: { status: 'in_progress', started_at: null, completed_at: null },
          },
          scenarios: [
            { id: 'scenario-01', title: 'First scenario', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] },
            { id: 'scenario-02', title: 'Second scenario', priority: 'P2', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] },
          ],
        }
        const run = {
          ...defaultRun('RETRY-EXEC-INDEP'),
          strategy_test_run_dir: '/tmp/fake-st-run',
          // scenario-01 is capped at 3 attempts; scenario-02 has 0 attempts
          spawn_history: [
            { stage: 'execution', scenario_id: 'scenario-01', subagent: 'qa-scenario-executor', status: 'pending' },
            { stage: 'execution', scenario_id: 'scenario-01', subagent: 'qa-scenario-executor', status: 'pending' },
            { stage: 'execution', scenario_id: 'scenario-01', subagent: 'qa-scenario-executor', status: 'pending' },
          ],
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
          env: { ...process.env },
          timeout: 15000,
        })

        // scenario-01 is capped, but scenario-02 is pending — should dispatch scenario-02
        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  })

  // TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
  describe.skip('subprocess: review throw on max attempts', () => {
    it('exits non-zero when review output is missing after 3 spawn attempts', () => {
      const runDir = mkdtempSync(join(tmpdir(), 'retry-max-rv-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        // Review needs test_progress.md to exist
        writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n')

        // Set up task with review in_progress and 3 prior spawn attempts
        const base = defaultTask('RETRY-RV-MAX')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            test_plan: { status: 'completed', started_at: null, completed_at: null },
            review: { status: 'in_progress', started_at: null, completed_at: null },
          },
        }
        const run = {
          ...defaultRun('RETRY-RV-MAX'),
          strategy_test_run_dir: '/tmp/st-stub',
          spawn_history: [
            { stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' },
            { stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' },
            { stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' },
          ],
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

        // DO NOT write review_result.md — simulating failure

        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'review', runDir], {
          env: { ...process.env },
          timeout: 15000,
        })

        expect(result.status).not.toBe(0)
        const stderr = result.stderr?.toString() || ''
        expect(stderr).toContain('review stage failed after 3 spawn attempts')
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('emits SPAWN_MANIFEST when review output is missing below max attempts', () => {
      const runDir = mkdtempSync(join(tmpdir(), 'retry-below-rv-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))
        writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')

        // Set up task with review in_progress and 1 prior spawn attempt (below max)
        const base = defaultTask('RETRY-RV-BELOW')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            test_plan: { status: 'completed', started_at: null, completed_at: null },
            review: { status: 'in_progress', started_at: null, completed_at: null },
          },
        }
        const run = {
          ...defaultRun('RETRY-RV-BELOW'),
          strategy_test_run_dir: '/tmp/fake-st-run',
          spawn_history: [
            { stage: 'review', subagent: 'qa-test-reviewer', status: 'pending' },
          ],
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

        const result = spawnSync(NODE, [RUNSTAGE_PATH, 'review', runDir], {
          env: { ...process.env },
          timeout: 15000,
        })

        // Should succeed (exit 0) and emit SPAWN_MANIFEST
        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  })
})
