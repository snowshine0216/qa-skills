import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { STAGE_ORDER, defaultTask, loadState, saveState, updateStageStatus, updateScenarioStatus, isRunCompleted, beginStage, finishStage, listPendingItems, beginStageWithEvent, finishStageWithEvent, resetStage } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

describe('workflowState', () => {
  describe('STAGE_ORDER', () => {
    it('has 11 stages in correct order with init first and final_report terminal', () => {
      expect(STAGE_ORDER).toEqual([
        'init',
        'dependency_classification',
        'profile_collection',
        'test_objects_manifest',
        'test_plan',
        'review',
        'user_plan_approval',
        'object_creation',
        'execution',
        'knowledge_save',
        'final_report',
      ])
    })

    it('STAGE_ORDER places test_objects_manifest between profile_collection and test_plan', () => {
      expect(STAGE_ORDER.indexOf('test_objects_manifest')).toBe(STAGE_ORDER.indexOf('profile_collection') + 1)
      expect(STAGE_ORDER.indexOf('test_plan')).toBe(STAGE_ORDER.indexOf('test_objects_manifest') + 1)
    })

    it('places knowledge_save immediately before final_report', () => {
      const ksIdx = STAGE_ORDER.indexOf('knowledge_save')
      const frIdx = STAGE_ORDER.indexOf('final_report')
      expect(frIdx).toBe(ksIdx + 1)
      expect(frIdx).toBe(STAGE_ORDER.length - 1)
    })

    it('does not include removed stages knowledge_retrieval, learning, or knowledge_injection', () => {
      expect(STAGE_ORDER).not.toContain('knowledge_retrieval')
      expect(STAGE_ORDER).not.toContain('learning')
      expect(STAGE_ORDER).not.toContain('knowledge_injection')
    })
  })

  describe('defaultTask', () => {
    it('creates a task with all stages pending and no removed stages', () => {
      const envs = {
        library: {
          urls: { default: 'https://env.com' },
          users: { default: { user: 'user1', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } },
        },
      }
      const task = defaultTask('BCIN-2681', '/path/plan.md', envs, { headless: true })
      expect(Object.keys(task.stages).sort()).toEqual([
        'dependency_classification',
        'execution',
        'final_report',
        'init',
        'knowledge_save',
        'object_creation',
        'profile_collection',
        'review',
        'test_objects_manifest',
        'test_plan',
        'user_plan_approval',
      ])
      expect(task.stages.knowledge_save.status).toBe('pending')
    })
  })

  describe('defaultRun', () => {
    it('seeds strategy_test_run_dir as null', () => {
      const run = defaultRun('BCIN-2681')
      expect(run.strategy_test_run_dir).toBe(null)
    })

    it('does not include removed completion fields', () => {
      const run = defaultRun('BCIN-2681')
      expect(run).not.toHaveProperty('knowledge_retrieval_completed_at')
      expect(run).not.toHaveProperty('learning_completed_at')
      expect(run).not.toHaveProperty('knowledge_injection_completed_at')
    })
  })

  describe('updateStageStatus', () => {
    it('returns new task with updated stage status', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const updated = updateStageStatus(task, 'init', 'completed')
      expect(updated.stages.init.status).toBe('completed')
      expect(updated.stages.init.completed_at).toBeTruthy()
      // Original unchanged
      expect(task.stages.init.status).toBe('pending')
    })

    it('sets started_at on in_progress', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const updated = updateStageStatus(task, 'test_plan', 'in_progress')
      expect(updated.stages.test_plan.status).toBe('in_progress')
      expect(updated.stages.test_plan.started_at).toBeTruthy()
    })
  })

  describe('beginStage / finishStage', () => {
    it('beginStage sets in_progress + started_at', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'dependency_classification')
      expect(updatedTask.stages.dependency_classification.status).toBe('in_progress')
      expect(updatedTask.stages.dependency_classification.started_at).toBeTruthy()
      // run is returned unchanged
      expect(updatedRun).toBe(run)
      // Immutable
      expect(task.stages.dependency_classification.status).toBe('pending')
    })

    it('finishStage sets completed + completed_at', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: started } = beginStage(task, run, 'init')
      const { task: finished, run: finishedRun } = finishStage(started, run, 'init')
      expect(finished.stages.init.status).toBe('completed')
      expect(finished.stages.init.completed_at).toBeTruthy()
      // run is returned unchanged
      expect(finishedRun).toBe(run)
    })

    it('finishStage with status=skipped sets skipped + skipped_reason', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: finished } = finishStage(task, run, 'object_creation', {
        status: 'skipped',
        skipped_reason: 'No pending items',
      })
      expect(finished.stages.object_creation.status).toBe('skipped')
      expect(finished.stages.object_creation.skipped_reason).toBe('No pending items')
    })

    it('finishStage completed after previously skipped does not carry stale skipped_reason', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: skipped } = finishStage(task, run, 'object_creation', {
        status: 'skipped',
        skipped_reason: 'No pending items',
      })
      const { task: completed } = finishStage(skipped, run, 'object_creation', { status: 'completed' })
      expect(completed.stages.object_creation.status).toBe('completed')
      expect(completed.stages.object_creation.skipped_reason).toBeUndefined()
    })

    it('finishStage on knowledge_save does NOT mark task as completed (final_report is the final stage)', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: finished } = finishStage(task, run, 'knowledge_save')
      expect(finished.status).not.toBe('completed')
    })

    it('finishStage on final_report marks task as completed', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: finished } = finishStage(task, run, 'final_report')
      expect(finished.status).toBe('completed')
    })

    it('finishStage on final_report with status=skipped also marks task as completed', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: finished } = finishStage(task, run, 'final_report', {
        status: 'skipped',
        skipped_reason: 'no-scenarios-to-summarize',
      })
      expect(finished.status).toBe('completed')
      expect(finished.stages.final_report.status).toBe('skipped')
    })
  })

  describe('listPendingItems', () => {
    it('returns items_pending array for a stage', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const taskWithItems = {
        ...task,
        stages: {
          ...task.stages,
          object_creation: {
            status: 'in_progress',
            items_pending: ['a.csv', 'Dashboard-1'],
          },
        },
      }
      expect(listPendingItems(taskWithItems, 'object_creation')).toEqual(['a.csv', 'Dashboard-1'])
    })

    it('returns empty array when stage has no items_pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(listPendingItems(task, 'object_creation')).toEqual([])
    })
  })

  describe('updateScenarioStatus', () => {
    it('updates scenario in the scenarios array', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const withScenarios = {
        ...task,
        scenarios: [
          { id: 'scenario-01', title: 'Test A', priority: 'P1', status: 'pending' },
          { id: 'scenario-02', title: 'Test B', priority: 'P2', status: 'pending' },
        ],
      }
      const updated = updateScenarioStatus(withScenarios, 'scenario-01', 'pass', {
        steps_total: 5,
        steps_pass: 5,
        lessons_captured: 2,
      })
      expect(updated.scenarios[0].status).toBe('pass')
      expect(updated.scenarios[0].steps_total).toBe(5)
      expect(updated.scenarios[1].status).toBe('pending')
      // Original unchanged
      expect(withScenarios.scenarios[0].status).toBe('pending')
    })

    // Fix A1 (Task 2): v1 callers omit the 5th `{ manifest }` argument entirely and must
    // see byte-identical behavior to before this fix — including the pre-existing silent
    // no-op on an unknown scenario id (a `.map` miss just returns the array unchanged).
    it('v1 (no manifest arg): silently no-ops on an unknown scenario id — regression pin', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const withScenarios = { ...task, scenarios: [{ id: 'scenario-01', status: 'pending' }] }
      const updated = updateScenarioStatus(withScenarios, 'scenario-ghost', 'pass', { steps_pass: 1 })
      expect(updated.scenarios).toEqual(withScenarios.scenarios)
    })

    describe('v2 — manifest-aware rejection (fix A1)', () => {
      const MANIFEST = {
        coverage_contract_version: 2,
        source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
        execution_units: [
          { id: 'unit-1', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
        ],
      }

      it('updates normally when the scenario id is a known manifest browser unit', () => {
        const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
        const withScenarios = { ...task, scenarios: [{ id: 'unit-1', status: 'pending' }] }
        const updated = updateScenarioStatus(withScenarios, 'unit-1', 'pass', { steps_pass: 3 }, { manifest: MANIFEST })
        expect(updated.scenarios[0]).toEqual({ id: 'unit-1', status: 'pass', steps_pass: 3 })
      })

      it('throws a typed UNIT_NOT_IN_MANIFEST error instead of silently no-op\'ing on an unknown id', () => {
        const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
        const withScenarios = { ...task, scenarios: [{ id: 'unit-1', status: 'pending' }] }
        let caught = null
        try {
          updateScenarioStatus(withScenarios, 'unit-ghost', 'pass', { steps_pass: 1 }, { manifest: MANIFEST })
        } catch (err) {
          caught = err
        }
        expect(caught).not.toBeNull()
        expect(caught.code).toBe('UNIT_NOT_IN_MANIFEST')
        // Never partially mutates on the rejected path.
        expect(withScenarios.scenarios[0].status).toBe('pending')
      })
    })

    // Task 5 (fix A2, part 3): 'blocked' + a structured status_reason — persisted by
    // runExecution's stage-completion path (coverage-contract/eligibility.mjs's
    // evaluateUnitEligibility) when a pending unit is still not eligible to dispatch.
    // No dedicated enum validation exists on this function (it never has — status is
    // spread straight through), so this pins the CONTRACT the doc comment at the top of
    // this module now documents, not a new runtime check.
    describe('status: \'blocked\' with a structured status_reason (fix A2, part 3)', () => {
      it('accepts a structured { code, detail } status_reason exactly like any other details field', () => {
        const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
        const withScenarios = { ...task, scenarios: [{ id: 'scenario-02', status: 'pending' }] }
        const reason = { code: 'DEPENDENCY_UNMET', detail: { from: 'scenario-01', to: 'scenario-02', type: 'requires_pass', producerStatus: 'fail' } }
        const updated = updateScenarioStatus(withScenarios, 'scenario-02', 'blocked', { status_reason: reason })
        expect(updated.scenarios[0].status).toBe('blocked')
        expect(updated.scenarios[0].status_reason).toEqual(reason)
      })

      it('clears a previously-persisted status_reason by passing status_reason: undefined (re-entry — the value is dropped entirely once serialized)', () => {
        const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
        const withScenarios = {
          ...task,
          scenarios: [{ id: 'scenario-02', status: 'blocked', status_reason: { code: 'DEPENDENCY_UNMET', detail: {} } }],
        }
        const updated = updateScenarioStatus(withScenarios, 'scenario-02', 'pending', { status_reason: undefined })
        expect(updated.scenarios[0].status).toBe('pending')
        expect(updated.scenarios[0].status_reason).toBeUndefined()
        // The key is truly gone once written to disk (JSON.stringify drops `undefined`),
        // not merely set to the literal value `undefined` in memory.
        expect(JSON.parse(JSON.stringify(updated.scenarios[0]))).not.toHaveProperty('status_reason')
      })
    })
  })

  describe('isRunCompleted', () => {
    it('returns true when final_report stage is completed', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const done = updateStageStatus(task, 'final_report', 'completed')
      expect(isRunCompleted(done)).toBe(true)
    })

    it('returns true when final_report stage is skipped (non-fatal)', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const done = updateStageStatus(task, 'final_report', 'skipped')
      expect(isRunCompleted(done)).toBe(true)
    })

    it('returns false when knowledge_save is completed but final_report is still pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const done = updateStageStatus(task, 'knowledge_save', 'completed')
      expect(isRunCompleted(done)).toBe(false)
    })

    it('returns false when no stages are completed', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(isRunCompleted(task)).toBe(false)
    })
  })

  describe('final_report stage', () => {
    it('STAGE_ORDER includes final_report after knowledge_save', () => {
      expect(STAGE_ORDER).toContain('final_report')
      expect(STAGE_ORDER.indexOf('final_report')).toBe(STAGE_ORDER.indexOf('knowledge_save') + 1)
    })

    it('defaultTask seeds final_report stage', () => {
      const t = defaultTask('R1', '/p', null, {})
      expect(t.stages.final_report).toEqual({ status: 'pending', started_at: null, completed_at: null })
    })

    it('isRunCompleted requires final_report (not knowledge_save) to be done', () => {
      const t = defaultTask('R1', '/p', null, {})
      const withKs = updateStageStatus(t, 'knowledge_save', 'completed')
      expect(isRunCompleted(withKs)).toBe(false)
      const withFr = updateStageStatus(withKs, 'final_report', 'completed')
      expect(isRunCompleted(withFr)).toBe(true)
    })

    it('finishStage on final_report sets task.status to completed', () => {
      const t = defaultTask('R1', '/p', null, {})
      const r = defaultRun('R1')
      const out = finishStage(t, r, 'final_report')
      expect(out.task.status).toBe('completed')
    })
  })

  describe('workflowState — profile_collection stage', () => {
    it('STAGE_ORDER places profile_collection between dependency_classification and test_plan', () => {
      const depIdx = STAGE_ORDER.indexOf('dependency_classification')
      const profIdx = STAGE_ORDER.indexOf('profile_collection')
      const planIdx = STAGE_ORDER.indexOf('test_plan')
      expect(depIdx).toBeGreaterThanOrEqual(0)
      expect(profIdx).toBe(depIdx + 1)
      expect(planIdx).toBe(profIdx + 2)
    })

    it('defaultTask initializes profile_collection as pending', () => {
      const task = defaultTask('R', '/plan.md', null, {})
      expect(task.stages.profile_collection).toEqual({
        status: 'pending',
        started_at: null,
        completed_at: null,
      })
    })

  })

  describe('loadState / saveState round-trip (I/O)', () => {
    it('creates fresh state when no files exist', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wf-test-'))
      try {
        const state = await loadState(dir, {
          runId: 'BCIN-1234',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })
        expect(state.task.run_id).toBe('BCIN-1234')
        expect(state.task.stages.init.status).toBe('pending')
        expect(state.taskPath).toContain('task.json')
        expect(state.runPath).toContain('run.json')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('round-trips via save and re-load', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wf-test-'))
      try {
        const state = await loadState(dir, {
          runId: 'BCIN-5678',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })
        const updatedTask = updateStageStatus(state.task, 'init', 'completed')
        await saveState({ ...state, task: updatedTask })

        const reloaded = await loadState(dir, {
          runId: 'BCIN-5678',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })
        expect(reloaded.task.stages.init.status).toBe('completed')
        expect(reloaded.task.run_id).toBe('BCIN-5678')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('preserves a newer sticky trace-write failure recorded directly on disk', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wf-test-sticky-'))
      try {
        const state = await loadState(dir, {
          runId: 'BCIN-STICKY', qaPlanPath: '/plan.md', envs: null, flags: {},
        })
        await saveState(state)
        const sticky = {
          count: 2,
          first_failed_at: '2026-08-01T00:00:00.000Z',
          last_failed_at: '2026-08-01T00:01:00.000Z',
          last_reason: 'trace append failed',
        }
        writeFileSync(state.runPath, JSON.stringify({ ...state.run, trace_write_failures: sticky }))

        await saveState(state)

        expect(JSON.parse(readFileSync(state.runPath, 'utf8')).trace_write_failures).toEqual(sticky)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('merges existing state on resume', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wf-test-'))
      try {
        const state1 = await loadState(dir, {
          runId: 'BCIN-RES',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })
        const updated1 = updateStageStatus(state1.task, 'init', 'completed')
        await saveState({ ...state1, task: updated1 })

        const state2 = await loadState(dir, {
          runId: 'BCIN-RES',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })
        expect(state2.task.stages.init.status).toBe('completed')
        expect(state2.task.stages.test_plan.status).toBe('pending')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('merges new knowledge_save stage into existing task.json that lacks it (backwards compat)', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wf-test-compat-'))
      try {
        // Simulate an old task.json without knowledge_save stage
        const { writeFileSync: wf } = await import('node:fs')
        const oldTask = {
          run_id: 'BCIN-OLD',
          qa_plan_path: '/plan.md',
          env_url: 'http://test.com',
          user: 'u',
          status: 'in_progress',
          flags: { headless: true },
          stages: {
            init: { status: 'completed', started_at: null, completed_at: null },
            dependency_classification: { status: 'pending', started_at: null, completed_at: null },
            test_plan: { status: 'pending', started_at: null, completed_at: null },
            review: { status: 'pending', started_at: null, completed_at: null },
            object_creation: { status: 'pending', started_at: null, completed_at: null },
            execution: { status: 'pending', started_at: null, completed_at: null },
          },
          review_iteration: 0,
          scenarios: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
        wf(join(dir, 'task.json'), JSON.stringify(oldTask))
        wf(join(dir, 'run.json'), JSON.stringify({ run_id: 'BCIN-OLD', started_at: new Date().toISOString(), spawn_history: [] }))

        const state = await loadState(dir, {
          runId: 'BCIN-OLD',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })

        // Old stage (init) preserved from disk
        expect(state.task.stages.init.status).toBe('completed')
        // New stage added by default merge
        expect(state.task.stages.knowledge_save).toBeDefined()
        expect(state.task.stages.knowledge_save.status).toBe('pending')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('review_iteration persists through saveState/loadState', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wf-test-'))
      try {
        const state = await loadState(dir, {
          runId: 'BCIN-REV',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })
        expect(state.task.review_iteration).toBe(0)

        const updatedTask = { ...state.task, review_iteration: 2 }
        await saveState({ ...state, task: updatedTask })

        const reloaded = await loadState(dir, {
          runId: 'BCIN-REV',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { headless: true },
        })
        expect(reloaded.task.review_iteration).toBe(2)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})

describe('beginStageWithEvent / finishStageWithEvent', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-ws-events-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('beginStageWithEvent appends a start event to events.jsonl', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    const raw = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(raw).toContain('"kind":"start"')
    expect(raw).toContain('"stage":"init"')
  })

  it('finishStageWithEvent appends an end event', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    await finishStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    const lines = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]).kind).toBe('start')
    expect(JSON.parse(lines[1]).kind).toBe('end')
  })

  it('is idempotent across re-invocation (resume scenario)', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    await beginStageWithEvent(task, run, 'init', { runDir, attempt: 1 })
    const lines = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n')
    expect(lines).toHaveLength(1)
  })

  it('beginStageWithEvent + finishStageWithEvent reflect pure stage transitions', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1, run: r1 } = await beginStageWithEvent(task, run, 'init', { runDir })
    expect(t1.stages.init.status).toBe('in_progress')
    // run is returned unchanged
    expect(r1).toBe(run)
    const { task: t2, run: r2 } = await finishStageWithEvent(t1, r1, 'init', { runDir })
    expect(t2.stages.init.status).toBe('completed')
    expect(r2).toBe(r1)
  })

  it('finishStageWithEvent passes skipped status and skipped_reason through to finishStage', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1, run: r1 } = await beginStageWithEvent(task, run, 'init', { runDir })
    const { task: t2 } = await finishStageWithEvent(t1, r1, 'init', { runDir, status: 'skipped', skipped_reason: 'no objects' })
    expect(t2.stages.init.status).toBe('skipped')
    expect(t2.stages.init.skipped_reason).toBe('no objects')
  })

  it('beginStageWithEvent and finishStageWithEvent return the pure result when runDir is omitted', async () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1, run: r1 } = await beginStageWithEvent(task, run, 'init')
    expect(t1.stages.init.status).toBe('in_progress')
    const { task: t2 } = await finishStageWithEvent(t1, r1, 'init')
    expect(t2.stages.init.status).toBe('completed')
  })
})

describe('resetStage', () => {
  it('returns a fresh pending stage — clears started_at and completed_at', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: inProgress } = beginStage(task, run, 'init')
    const reset = resetStage(inProgress, 'init')
    expect(reset.stages.init.status).toBe('pending')
    expect(reset.stages.init.started_at).toBeNull()
    expect(reset.stages.init.completed_at).toBeNull()
  })

  it('does not mutate the input task', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const original = { ...task.stages }
    resetStage(task, 'init')
    expect(task.stages).toEqual(original)
  })

  it('leaves other stages untouched', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const task2 = {
      ...task,
      stages: {
        ...task.stages,
        test_plan: {
          status: 'completed',
          started_at: '2026-04-25T08:00:00.000Z',
          completed_at: '2026-04-25T08:01:00.000Z',
        },
      },
    }
    const result = resetStage(task2, 'review')
    expect(result.stages.test_plan.status).toBe('completed')
    expect(result.stages.review.status).toBe('pending')
  })
})

describe('beginStage — D0 resume safety', () => {
  it('preserves started_at when stage is already in_progress', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const first = beginStage(task, run, 'object_creation')
    const originalStartedAt = first.task.stages.object_creation.started_at
    expect(originalStartedAt).toBeTruthy()

    const second = beginStage(first.task, first.run, 'object_creation')
    expect(second.task.stages.object_creation.started_at).toBe(originalStartedAt)
  })

  it('sets started_at on first call from pending', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    expect(task.stages.object_creation.started_at).toBe(null)
    const result = beginStage(task, run, 'object_creation')
    expect(result.task.stages.object_creation.started_at).toBeTruthy()
    expect(result.task.stages.object_creation.status).toBe('in_progress')
  })
})

describe('finishStage — D0 skipped_at', () => {
  it('sets skipped_at when status is skipped', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1 } = beginStage(task, run, 'object_creation')
    const { task: t2 } = finishStage(t1, run, 'object_creation', {
      status: 'skipped',
      skipped_reason: 'no work',
    })
    expect(t2.stages.object_creation.skipped_at).toBeTruthy()
    expect(t2.stages.object_creation.completed_at).toBeUndefined()
    expect(t2.stages.object_creation.skipped_reason).toBe('no work')
  })

  it('sets completed_at (not skipped_at) when status is completed', () => {
    const task = defaultTask('R1', '/p.md', null, {})
    const run = defaultRun('R1')
    const { task: t1 } = beginStage(task, run, 'object_creation')
    const { task: t2 } = finishStage(t1, run, 'object_creation', { status: 'completed' })
    expect(t2.stages.object_creation.completed_at).toBeTruthy()
    expect(t2.stages.object_creation.skipped_at).toBeUndefined()
  })
})

describe('finishStageWithEvent — D1 end timestamp', () => {
  it('end event for skipped stage uses skipped_at, not started_at', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qabt-d1-'))
    try {
      const task = defaultTask('R1', '/p.md', null, {})
      const run = defaultRun('R1')
      const begun = await beginStageWithEvent(task, run, 'object_creation', { runDir })
      await new Promise(r => setTimeout(r, 10))
      const finished = await finishStageWithEvent(begun.task, begun.run, 'object_creation', {
        runDir,
        status: 'skipped',
        skipped_reason: 'no work',
      })
      const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
        .trim().split('\n').map(l => JSON.parse(l))
      const start = events.find(e => e.kind === 'start')
      const end = events.find(e => e.kind === 'end')
      expect(start.timestamp).toBe(begun.task.stages.object_creation.started_at)
      expect(end.timestamp).toBe(finished.task.stages.object_creation.skipped_at)
      expect(end.timestamp).not.toBe(start.timestamp)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('defaultRun (narrowed by per-unit rework)', () => {
  it('returns only immutable run metadata fields', () => {
    const run = defaultRun('BCDA-8653')
    // run_key and finalized_at are run IDENTITY and run LIFECYCLE — both are
    // metadata by this test's own standard, and lib/run-trace reads both. The
    // narrowing this test guards is against mutable per-stage state creeping
    // back in, which the negative assertions below still enforce.
    expect(run).toEqual({
      run_id: 'BCDA-8653',
      run_key: expect.any(String),
      strategy_test_run_dir: null,
      started_at: expect.any(String),
      finalized_at: null,
    })
    expect(run).not.toHaveProperty('updated_at')
    expect(run).not.toHaveProperty('last_active_stage')
    expect(run).not.toHaveProperty('init_completed_at')
    expect(run).not.toHaveProperty('object_creation_completed_at')
    expect(run).not.toHaveProperty('spawn_history')
    expect(run).not.toHaveProperty('summary')
  })
})

describe('beginStage / finishStage no longer touch run', () => {
  it('beginStage returns the run unchanged', () => {
    const task = defaultTask('R', '/p', null, {})
    const run = defaultRun('R')
    const result = beginStage(task, run, 'init')
    expect(result.run).toBe(run)
  })
  it('finishStage returns the run unchanged', () => {
    const task = defaultTask('R', '/p', null, {})
    const run = defaultRun('R')
    const result = finishStage(task, run, 'init', { status: 'completed' })
    expect(result.run).toBe(run)
  })
})

describe('appendSpawnHistory and recordItemCompletion are removed', () => {
  it('does not export appendSpawnHistory', async () => {
    const mod = await import('../../lib/run-context/workflowState.mjs')
    expect(mod.appendSpawnHistory).toBeUndefined()
  })
  it('does not export recordItemCompletion', async () => {
    const mod = await import('../../lib/run-context/workflowState.mjs')
    expect(mod.recordItemCompletion).toBeUndefined()
  })
})

it('does not accept an earlier report completion for a later checkpoint publication', () => {
  const task = { stages: { final_report: { status: 'completed' } }, checkpoint_publication_id: 'B', final_report_checkpoint_publication_id: 'A' }
  expect(isRunCompleted(task)).toBe(false)
  expect(isRunCompleted({ ...task, final_report_checkpoint_publication_id: 'B' })).toBe(true)
})

it.each(['completed', 'skipped'])('finishes the current publication report with %s credit', (status) => {
  const task = { ...defaultTask('R', '/p', null, {}), checkpoint_publication_id: 'B', final_report_checkpoint_publication_id: 'A' }
  const { task: finished } = finishStage(task, defaultRun('R'), 'final_report', { status })
  expect(finished.final_report_checkpoint_publication_id).toBe('B')
  expect(isRunCompleted(finished)).toBe(true)
  expect(task.final_report_checkpoint_publication_id).toBe('A')
})
