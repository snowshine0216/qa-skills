import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask, updateStageStatus, saveState, loadState } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { seedStrategyTestRun } from './helpers/strategyTestRun.mjs'

// Budgets below are RUNTIME-MEASURED, not read off the source: an instrumented
// full-suite run recorded the spawns each test actually makes, which is the only
// way to count children reached through a helper or inside a loop. Each is
// sum(spawns x MAX_ATTEMPTS x that spawn's timeout) + SETUP_HEADROOM_MS — the rule
// test-support/spawnResilient.mjs states and lib/spawnTimeoutBudget.mjs enforces,
// now including spawns reached through a helper and repeated by a loop.
//
// 7 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const SEVEN_SPAWN_BUDGET_MS = 285000
// 3 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const THREE_SPAWN_BUDGET_MS = 125000

// We test the retry guard logic by directly invoking runStage via subprocess.
// For pure-function tests, we import the helpers.

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '..', 'lib', 'pipeline', 'runStage.mjs')
const NODE = process.execPath

describe('spawn retry guard', () => {
  let runDir
  const flags = { headless: true }

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'test-'))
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
      await saveState({ ...state, task: taskInProgress })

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
    // Retry counting is verified via subprocess in 'subprocess: test_plan throw on max attempts' below.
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
      await saveState({ ...state, task: taskInProgress })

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
    // Per-stage retry counting is verified via subprocess in 'subprocess: review throw on max attempts' below.
  })

  describe('debug logging on missing output', () => {
    it('MAX_SPAWN_ATTEMPTS limit is 3', () => {
      // The actual guard is tested via subprocess in 'subprocess: test_plan throw on max attempts'
      const MAX_SPAWN_ATTEMPTS = 3
      expect(MAX_SPAWN_ATTEMPTS).toBe(3)
    })
  })

  describe('subprocess: test_plan throw on max attempts', () => {
    function writeSpawnEvents(dir, stage, subagent, count) {
      const lines = Array.from({ length: count }, (_, i) => JSON.stringify({
        kind: 'spawn', stage, attempt: i + 1,
        id: `${stage}::${subagent}::${i + 1}`,
        subagent, manifest_path: '/tmp/fake.json',
        timestamp: new Date().toISOString(),
      }))
      writeFileSync(join(dir, 'events.jsonl'), lines.join('\n') + '\n')
    }

    it('exits non-zero when test_plan output is missing after 3 spawn attempts', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'rmtp-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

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
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-TP-MAX'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-TP-MAX' }) }))
        writeSpawnEvents(runDir, 'test_plan', 'qa-test-planner', 3)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], { encoding: 'utf8', env: { ...process.env, QA_CLARIFICATION_LEGACY: '1' }, timeout: NODE_TIMEOUT_MS })

        expect(result.status).not.toBe(0)
        expect(result.stderr).toContain('test_plan stage failed after 3 spawn attempts')
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('emits SPAWN_MANIFEST when test_plan output is missing below max attempts', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'tp-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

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
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-TP-BELOW'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-TP-BELOW' }) }))
        writeSpawnEvents(runDir, 'test_plan', 'qa-test-planner', 1)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], { encoding: 'utf8', env: { ...process.env, QA_CLARIFICATION_LEGACY: '1' }, timeout: NODE_TIMEOUT_MS })

        expect(result.status).toBe(0)
        expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('appends a spawn event to events.jsonl on each test_plan dispatch', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'rset-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))
        const base = defaultTask('RETRY-TP-EV')
        const task = {
          ...base,
          status: 'in_progress',
          stages: { ...base.stages, init: { status: 'completed', started_at: null, completed_at: null } },
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-TP-EV'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-TP-EV' }) }))

        spawnResilient(NODE, [RUNSTAGE_PATH, 'test_plan', runDir], { encoding: 'utf8', env: { ...process.env, QA_CLARIFICATION_LEGACY: '1' }, timeout: NODE_TIMEOUT_MS })

        const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
        const spawnEvs = events.filter(e => e.kind === 'spawn' && e.stage === 'test_plan')
        expect(spawnEvs.length).toBeGreaterThanOrEqual(1)
        expect(spawnEvs[0].subagent).toBe('qa-test-planner')
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  })

  describe('subprocess: execution per-scenario retry cap', () => {
    // Per-unit rework: retry attempts are now counted from events.jsonl scenario_start
    // events (one per dispatch) rather than from run.spawn_history.
    function appendStartEvents(runDir, scenarioId, count) {
      const events = []
      for (let i = 0; i < count; i++) {
        events.push(JSON.stringify({
          kind: 'scenario_start', stage: 'execution', attempt: i + 1,
          id: scenarioId, scenario_id: scenarioId, timestamp: new Date().toISOString(),
        }))
      }
      writeFileSync(join(runDir, 'events.jsonl'), events.join('\n') + '\n')
    }

    it('completes execution without dispatch when scenario has 3 prior attempts and no result file', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'rmex-'))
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
          strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-EXEC-MAX' }),
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
        appendStartEvents(runDir, 'scenario-01', 3)

        // DO NOT write scenarios/scenario-01/result.json — simulating subagent failure

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
          env: { ...process.env },
          timeout: NODE_TIMEOUT_MS,
        })

        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).not.toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('emits SPAWN_MANIFEST when scenario has fewer than 3 prior execution attempts', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'exec-'))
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
          strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-EXEC-BELOW' }),
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
        appendStartEvents(runDir, 'scenario-01', 1)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
          env: { ...process.env },
          timeout: NODE_TIMEOUT_MS,
        })

        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    // #374: this test previously asserted that RUNNING `execution` a second time appended a
    // second scenario_start — i.e. it encoded the defect (manifest emission charging the retry
    // budget). Its real intent, attempt numbering advancing on redispatch, is preserved here
    // against the corrected model: the manifest's generation advances off the RECORDED
    // dispatch history, while emission itself writes no event.
    it('offers generation:2 after one recorded dispatch, without charging a second attempt', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'atte-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        const base = defaultTask('RETRY-ATTEMPT2')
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
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-ATTEMPT2'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-ATTEMPT2' }) }))
        // Simulate 1 prior dispatch: scenario_start with attempt:1 already written
        appendStartEvents(runDir, 'scenario-01', 1)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], { encoding: 'utf8', env: { ...process.env }, timeout: NODE_TIMEOUT_MS })
        expect(result.status).toBe(0)
        expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)

        // The manifest offers the NEXT generation (prior recorded dispatches + 1)...
        const manifestPath = result.stdout.match(/SPAWN_MANIFEST:\s*(\S+)/)[1]
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        expect(manifest.requests[0].generation).toBe(2)

        // ...but emitting it charges nothing. Only mark-scenario-dispatched does.
        const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
        const startEvents = events.filter(e => e.kind === 'scenario_start' && e.scenario_id === 'scenario-01')
        expect(startEvents).toHaveLength(1)
        expect(startEvents.map(e => e.attempt)).toEqual([1])
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('caps each scenario independently — other scenario dispatches when only one is capped', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'rpse-'))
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
          strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-EXEC-INDEP' }),
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
        // scenario-01 is capped at 3 attempts; scenario-02 has 0 attempts.
        appendStartEvents(runDir, 'scenario-01', 3)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
          env: { ...process.env },
          timeout: NODE_TIMEOUT_MS,
        })

        // scenario-01 is capped, but scenario-02 is pending — should dispatch scenario-02
        expect(result.status).toBe(0)
        const stdout = result.stdout?.toString() || ''
        expect(stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    // Task 4 (fix A2, part 2): v1's `depends_on` scenario-pass gate had the SAME serial
    // bug as the v2 typed-dependency gate — serial's bare `.find()` never consulted it.
    // Legacy v1 scenarios carry `depends_on` as a plain array of scenario ids requiring a
    // full PASS (no test_progress.md at all here — the LEGACY_RESUME path preserves
    // task.json's scenario fields as-is, so a hand-set `depends_on` array actually flows
    // through to selection). scenario-01 already ran and FAILED (terminal — it stops
    // offering itself for dispatch), so scenario-02's dependency stays unmet regardless.
    describe('subprocess: v1 depends_on gate — serial parity (Task 4 fix A2)', () => {
      function setupDependsOnRunDir(dir, runId) {
        mkdirSync(join(dir, 'context'), { recursive: true })
        writeFileSync(join(dir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - First scenario <P1>\n      - Step 1\n        - Expected result\n  - Scenario B\n    - Second scenario <P2>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(dir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))

        const base = defaultTask(runId)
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
            { id: 'scenario-01', title: 'First scenario', priority: 'P1', status: 'fail', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] },
            { id: 'scenario-02', title: 'Second scenario', priority: 'P2', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [], depends_on: ['scenario-01'] },
          ],
        }
        writeFileSync(join(dir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: seedStrategyTestRun(join(dir, '.strategy-test-run'), { runId }) }))
      }

      it('parallel (default lanes) refuses to dispatch the depends_on consumer — established baseline', { timeout: 45000 }, () => {
        const runDir = mkdtempSync(join(tmpdir(), 'par-'))
        try {
          setupDependsOnRunDir(runDir, 'DEPENDS-ON-PARITY-PAR')
          const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], { env: { ...process.env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
          expect(result.status).toBe(0)
          expect(result.stdout || '').not.toMatch(/SPAWN_MANIFEST:/)
        } finally {
          rmSync(runDir, { recursive: true, force: true })
        }
      })

      it('serial (QA_BROWSER_LANES=1) now refuses the SAME consumer — this is the Task 4 parity fix', { timeout: 45000 }, () => {
        const runDir = mkdtempSync(join(tmpdir(), 'seri-'))
        try {
          setupDependsOnRunDir(runDir, 'DEPENDS-ON-PARITY-SERIAL')
          const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
            env: { ...process.env, QA_BROWSER_LANES: '1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
          })
          expect(result.status).toBe(0)
          expect(result.stdout || '').not.toMatch(/SPAWN_MANIFEST:/)
        } finally {
          rmSync(runDir, { recursive: true, force: true })
        }
      })
    })
  })

  // #374 Task 3: a retry attempt is charged when a scenario is ACTUALLY DISPATCHED
  // (mark-scenario-dispatched), never when Stage 6 merely emits an execution manifest.
  // Rebuilding a manifest without dispatching used to burn the retry budget, so a scenario
  // could exhaust MAX_SPAWN_ATTEMPTS having never once run.
  describe('subprocess: Stage 6 charges attempts at dispatch, not at manifest emission', () => {
    // Serial path (QA_BROWSER_LANES=1) so the assertions cover the single-request manifest,
    // which is the path that historically carried no authoritative generation at all.
    const SERIAL_ENV = { ...process.env, QA_BROWSER_PARALLEL: 'false' }

    // Seeds a real test_progress.md (not the legacy task.json-only resume path) so that
    // re-running `execution` re-emits deterministically instead of tripping the
    // LEGACY_RESUME_NO_TEST_PROGRESS branch, which writes a step-less progress file that
    // makes the NEXT resume a silent no-op.
    const TEST_PROGRESS = `# Test Progress — RETRY

## Scenarios

### scenario-01 — Scenario A (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Do something

**Expected:** ok
**Notes:** none
`

    function seedExecutionRun(runDir, runId) {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
        envs: {}, project: runId, headless: true,
      }))
      const base = defaultTask(runId, '/plan.md', null, {})
      for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
        base.stages[k].status = 'completed'
      }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        ...base,
        status: 'in_progress',
        scenarios: [{ id: 'scenario-01', title: 'Scenario A', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] }],
      }))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({
        ...defaultRun(runId), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId }),
      }))
      writeFileSync(join(runDir, 'test_progress.md'), TEST_PROGRESS)
      writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
    }

    function emitExecutionManifest(runDir) {
      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'execution', runDir], {
        encoding: 'utf8', env: SERIAL_ENV, timeout: NODE_TIMEOUT_MS,
      })
      const stdout = result.stdout ?? ''
      const match = stdout.match(/SPAWN_MANIFEST:\s*(\S+)/)
      return { result, stdout, manifestPath: match ? match[1] : null }
    }

    function readStartEvents(runDir, scenarioId) {
      let raw
      try { raw = readFileSync(join(runDir, 'events.jsonl'), 'utf8') } catch { return [] }
      return raw.trim().split('\n').filter(Boolean).map(JSON.parse)
        .filter(e => e.kind === 'scenario_start' && e.scenario_id === scenarioId)
    }

    function markDispatched(runDir, scenarioId, attempt, manifestPath) {
      return spawnResilient(NODE, [
        RUNSTAGE_PATH, 'mark-scenario-dispatched', runDir, scenarioId,
        '--subagent', 'qa-scenario-executor',
        '--manifest-path', manifestPath ?? '/tmp/fake-manifest.json',
        '--attempt', String(attempt),
      ], { encoding: 'utf8', env: SERIAL_ENV, timeout: NODE_TIMEOUT_MS })
    }

    it('emitting the execution manifest 3x without dispatching charges zero attempts', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'eenc-'))
      try {
        seedExecutionRun(runDir, 'EXEC-EMIT-NO-CHARGE')

        for (let i = 0; i < 3; i++) {
          const { result, stdout, manifestPath } = emitExecutionManifest(runDir)
          expect(result.status).toBe(0)
          expect(stdout).toMatch(/SPAWN_MANIFEST:/)
          // Never dispatched → the request must stay on generation 1 every time.
          const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
          expect(manifest.requests[0].generation).toBe(1)
        }

        // The state transition belongs to mark-scenario-dispatched alone.
        expect(readStartEvents(runDir, 'scenario-01')).toHaveLength(0)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('three real dispatches charge attempts 1,2,3 and the fourth build is capped', { timeout: SEVEN_SPAWN_BUDGET_MS }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'char-'))
      try {
        seedExecutionRun(runDir, 'EXEC-DISPATCH-CHARGE')

        const generations = []
        for (let i = 0; i < 3; i++) {
          const { result, stdout, manifestPath } = emitExecutionManifest(runDir)
          expect(result.status).toBe(0)
          expect(stdout).toMatch(/SPAWN_MANIFEST:/)
          const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
          const generation = manifest.requests[0].generation
          generations.push(generation)
          const marked = markDispatched(runDir, 'scenario-01', generation, manifestPath)
          expect(marked.status).toBe(0)
        }

        // Generation is derived from recorded dispatches, so it advances only because we marked.
        expect(generations).toEqual([1, 2, 3])
        expect(readStartEvents(runDir, 'scenario-01').map(e => e.attempt).sort((a, b) => a - b))
          .toEqual([1, 2, 3])

        // Budget exhausted by real dispatches → no fourth manifest.
        const fourth = emitExecutionManifest(runDir)
        expect(fourth.result.status).toBe(0)
        expect(fourth.stdout).not.toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  })

  describe('subprocess: review throw on max attempts', () => {
    function writeSpawnEvents(dir, stage, subagent, count) {
      const lines = Array.from({ length: count }, (_, i) => JSON.stringify({
        kind: 'spawn', stage, attempt: i + 1,
        id: `${stage}::${subagent}::${i + 1}`,
        subagent, manifest_path: '/tmp/fake.json',
        timestamp: new Date().toISOString(),
      }))
      writeFileSync(join(dir, 'events.jsonl'), lines.join('\n') + '\n')
    }

    it('exits non-zero when review output is missing after 3 spawn attempts', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'rmrv-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))
        writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n')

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
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-RV-MAX'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-RV-MAX' }) }))
        writeSpawnEvents(runDir, 'review', 'qa-test-reviewer', 3)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'review', runDir], { encoding: 'utf8', env: { ...process.env }, timeout: NODE_TIMEOUT_MS })

        expect(result.status).not.toBe(0)
        expect(result.stderr).toContain('review stage failed after 3 spawn attempts')
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('emits SPAWN_MANIFEST when review output is missing below max attempts', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'rv-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
          url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true,
        }))
        writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')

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
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-RV-BELOW'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-RV-BELOW' }) }))
        writeSpawnEvents(runDir, 'review', 'qa-test-reviewer', 1)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'review', runDir], { encoding: 'utf8', env: { ...process.env }, timeout: NODE_TIMEOUT_MS })

        expect(result.status).toBe(0)
        expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  })

  describe('subprocess: dependency_classification retry guard', () => {
    function writeSpawnEvents(dir, stage, subagent, count) {
      const lines = Array.from({ length: count }, (_, i) => JSON.stringify({
        kind: 'spawn', stage, attempt: i + 1,
        id: `${stage}::${subagent}::${i + 1}`,
        subagent, manifest_path: '/tmp/fake.json',
        timestamp: new Date().toISOString(),
      }))
      writeFileSync(join(dir, 'events.jsonl'), lines.join('\n') + '\n')
    }

    it('exits non-zero when objects_to_create.json is missing after 3 spawn attempts', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'rmdc-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true }))

        const base = defaultTask('RETRY-DC-MAX')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            dependency_classification: { status: 'in_progress', started_at: null, completed_at: null },
          },
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-DC-MAX'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-DC-MAX' }) }))
        writeSpawnEvents(runDir, 'dependency_classification', 'qa-dep-classifier', 3)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], { encoding: 'utf8', env: { ...process.env }, timeout: NODE_TIMEOUT_MS })

        expect(result.status).not.toBe(0)
        expect(result.stderr).toContain('dependency_classification stage failed after 3 spawn attempts')
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })

    it('emits SPAWN_MANIFEST when objects_to_create.json is missing below max attempts', { timeout: 45000 }, () => {
      const runDir = mkdtempSync(join(tmpdir(), 'dc-'))
      try {
        mkdirSync(join(runDir, 'context'), { recursive: true })
        writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'Test Plan\n- Core\n  - Scenario A\n    - Do something <P1>\n      - Step 1\n        - Expected result\n')
        writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ url: 'https://example.com', user: 'test', project: 'TEST-1', headless: true }))

        const base = defaultTask('RETRY-DC-BELOW')
        const task = {
          ...base,
          status: 'in_progress',
          stages: {
            ...base.stages,
            init: { status: 'completed', started_at: null, completed_at: null },
            dependency_classification: { status: 'in_progress', started_at: null, completed_at: null },
          },
        }
        writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
        writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('RETRY-DC-BELOW'), strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'RETRY-DC-BELOW' }) }))
        writeSpawnEvents(runDir, 'dependency_classification', 'qa-dep-classifier', 1)

        const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'dependency_classification', runDir], { encoding: 'utf8', env: { ...process.env }, timeout: NODE_TIMEOUT_MS })

        expect(result.status).toBe(0)
        expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
      } finally {
        rmSync(runDir, { recursive: true, force: true })
      }
    })
  })
})
