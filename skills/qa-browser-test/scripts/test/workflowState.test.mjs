import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  STAGE_ORDER,
  defaultTask,
  defaultRun,
  loadState,
  saveState,
  updateStageStatus,
  updateScenarioStatus,
  isRunCompleted,
  beginStage,
  finishStage,
  recordItemCompletion,
  listPendingItems,
  appendSpawnHistory,
} from '../lib/workflowState.mjs'

describe('workflowState', () => {
  describe('STAGE_ORDER', () => {
    it('has 12 stages in correct order with profile_collection between dependency_classification and test_plan, user_plan_approval between review and object_creation and final_report as terminal', () => {
      expect(STAGE_ORDER).toEqual([
        'init',
        'knowledge_retrieval',
        'dependency_classification',
        'profile_collection',
        'test_plan',
        'review',
        'user_plan_approval',
        'object_creation',
        'execution',
        'learning',
        'knowledge_injection',
        'final_report',
      ])
    })

    it('places knowledge_retrieval immediately after init', () => {
      const initIdx = STAGE_ORDER.indexOf('init')
      const retrievalIdx = STAGE_ORDER.indexOf('knowledge_retrieval')
      expect(retrievalIdx).toBe(initIdx + 1)
    })

    it('places knowledge_injection after learning, immediately before final_report', () => {
      const learningIdx = STAGE_ORDER.indexOf('learning')
      const injectionIdx = STAGE_ORDER.indexOf('knowledge_injection')
      const finalReportIdx = STAGE_ORDER.indexOf('final_report')
      expect(injectionIdx).toBe(learningIdx + 1)
      expect(finalReportIdx).toBe(injectionIdx + 1)
      expect(finalReportIdx).toBe(STAGE_ORDER.length - 1)
    })

    it('does not include prerequisite_analysis', () => {
      expect(STAGE_ORDER).not.toContain('prerequisite_analysis')
    })
  })

  describe('defaultTask', () => {
    it('creates a task with all stages pending', () => {
      const envs = {
        library: {
          urls: { default: 'https://env.com' },
          users: { default: { user: 'user1', pass_env: 'QA_LIBRARY_DEFAULT_PASS' } },
        },
      }
      const task = defaultTask('BCIN-2681', '/path/plan.md', envs, {
        headless: true,
      })
      expect(task.run_id).toBe('BCIN-2681')
      expect(task.qa_plan_path).toBe('/path/plan.md')
      expect(task.envs).toEqual(envs)
      expect(task.flags.headless).toBe(true)
      expect(task.stages.init.status).toBe('pending')
      expect(task.stages.test_plan.status).toBe('pending')
      expect(task.stages.review.status).toBe('pending')
      expect(task.stages.execution.status).toBe('pending')
      expect(task.stages.learning.status).toBe('pending')
      expect(task.scenarios).toEqual([])
      expect(task.status).toBe('pending')
    })

    it('sets object_creation to pending by default', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.stages.object_creation.status).toBe('pending')
    })

    it('includes dependency_classification stage as pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.stages.dependency_classification).toBeDefined()
      expect(task.stages.dependency_classification.status).toBe('pending')
    })

    it('does NOT include prerequisite_analysis stage', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.stages.prerequisite_analysis).toBeUndefined()
    })

    it('includes knowledge_retrieval stage as pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.stages.knowledge_retrieval).toBeDefined()
      expect(task.stages.knowledge_retrieval.status).toBe('pending')
    })

    it('includes knowledge_injection stage as pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.stages.knowledge_injection).toBeDefined()
      expect(task.stages.knowledge_injection.status).toBe('pending')
    })

    it('does NOT include prerequisites array or create_objects flag', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.prerequisites).toBeUndefined()
      expect(task.flags.create_objects).toBeUndefined()
    })

    it('includes timestamps', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(task.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    })

    it('includes review_iteration defaulting to 0', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.review_iteration).toBe(0)
    })

    it('includes user_plan_approval_iteration defaulting to 0', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.user_plan_approval_iteration).toBe(0)
    })

    it('includes user_plan_approval stage as pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.stages.user_plan_approval).toBeDefined()
      expect(task.stages.user_plan_approval.status).toBe('pending')
    })

    it('defaults skip_confirm to false', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(task.flags.skip_confirm).toBe(false)
    })

    it('accepts skip_confirm: true from flags', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true, skip_confirm: true })
      expect(task.flags.skip_confirm).toBe(true)
    })
  })

  describe('defaultRun', () => {
    it('creates a run with timestamps and empty spawn_history', () => {
      const run = defaultRun('BCIN-2681')
      expect(run.run_id).toBe('BCIN-2681')
      expect(run.started_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(run.spawn_history).toEqual([])
      expect(run.summary).toBeNull()
    })

    it('includes last_active_stage as null', () => {
      const run = defaultRun('X')
      expect(run.last_active_stage).toBeNull()
    })

    it('includes dependency_classification_completed_at as null', () => {
      const run = defaultRun('X')
      expect(run.dependency_classification_completed_at).toBeNull()
    })

    it('does NOT include prerequisite_analysis_completed_at', () => {
      const run = defaultRun('X')
      expect(run.prerequisite_analysis_completed_at).toBeUndefined()
    })

    it('includes knowledge_retrieval_completed_at as null', () => {
      const run = defaultRun('X')
      expect(run.knowledge_retrieval_completed_at).toBeNull()
    })

    it('includes knowledge_injection_completed_at as null', () => {
      const run = defaultRun('X')
      expect(run.knowledge_injection_completed_at).toBeNull()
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
    it('beginStage sets in_progress + started_at + last_active_stage', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: updatedTask, run: updatedRun } = beginStage(task, run, 'dependency_classification')
      expect(updatedTask.stages.dependency_classification.status).toBe('in_progress')
      expect(updatedTask.stages.dependency_classification.started_at).toBeTruthy()
      expect(updatedRun.last_active_stage).toBe('dependency_classification')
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
      expect(finishedRun.init_completed_at).toBeTruthy()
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

    it('finishStage on learning does NOT mark task as completed (final_report is the final stage)', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: finished } = finishStage(task, run, 'learning')
      expect(finished.status).not.toBe('completed')
    })

    it('finishStage on knowledge_injection does NOT mark task as completed (final_report is the final stage)', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const run = defaultRun('X')
      const { task: finished } = finishStage(task, run, 'knowledge_injection')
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

  describe('recordItemCompletion', () => {
    it('increments items_completed and removes itemKey from items_pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const taskWithItems = {
        ...task,
        stages: {
          ...task.stages,
          object_creation: {
            status: 'in_progress',
            items_total: 3,
            items_completed: 0,
            items_pending: ['file_a.csv', 'file_b.csv', 'Dashboard-1'],
          },
        },
      }
      const updated = recordItemCompletion(taskWithItems, 'object_creation', 'file_a.csv')
      expect(updated.stages.object_creation.items_completed).toBe(1)
      expect(updated.stages.object_creation.items_pending).toEqual(['file_b.csv', 'Dashboard-1'])
      // Immutable
      expect(taskWithItems.stages.object_creation.items_completed).toBe(0)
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

  describe('appendSpawnHistory', () => {
    it('appends an entry to run.spawn_history immutably', () => {
      const run = defaultRun('X')
      const entry = { stage: 'test_plan', subagent: 'qa-test-planner', status: 'pending' }
      const updated = appendSpawnHistory(run, entry)
      expect(updated.spawn_history).toHaveLength(1)
      expect(updated.spawn_history[0]).toEqual(entry)
      // Immutable
      expect(run.spawn_history).toHaveLength(0)
    })

    it('preserves existing history entries', () => {
      const run = { ...defaultRun('X'), spawn_history: [{ stage: 'init', status: 'done' }] }
      const updated = appendSpawnHistory(run, { stage: 'test_plan', status: 'pending' })
      expect(updated.spawn_history).toHaveLength(2)
      expect(updated.spawn_history[0].stage).toBe('init')
      expect(updated.spawn_history[1].stage).toBe('test_plan')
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

    it('returns false when knowledge_injection is completed but final_report is still pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const done = updateStageStatus(task, 'knowledge_injection', 'completed')
      expect(isRunCompleted(done)).toBe(false)
    })

    it('returns false when learning is completed but final_report is still pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      const done = updateStageStatus(task, 'learning', 'completed')
      expect(isRunCompleted(done)).toBe(false)
    })

    it('returns false when no stages are completed', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { headless: true })
      expect(isRunCompleted(task)).toBe(false)
    })
  })

  describe('final_report stage', () => {
    it('STAGE_ORDER includes final_report after knowledge_injection', () => {
      expect(STAGE_ORDER).toContain('final_report')
      expect(STAGE_ORDER.indexOf('final_report')).toBe(STAGE_ORDER.indexOf('knowledge_injection') + 1)
    })

    it('defaultTask seeds final_report stage', () => {
      const t = defaultTask('R1', '/p', null, {})
      expect(t.stages.final_report).toEqual({ status: 'pending', started_at: null, completed_at: null })
    })

    it('defaultRun has final_report_completed_at = null', () => {
      expect(defaultRun('R1').final_report_completed_at).toBe(null)
    })

    it('isRunCompleted requires final_report (not knowledge_injection) to be done', () => {
      const t = defaultTask('R1', '/p', null, {})
      t.stages.knowledge_injection.status = 'completed'
      expect(isRunCompleted(t)).toBe(false)
      t.stages.final_report.status = 'completed'
      expect(isRunCompleted(t)).toBe(true)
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
      expect(planIdx).toBe(profIdx + 1)
    })

    it('defaultTask initializes profile_collection as pending', () => {
      const task = defaultTask('R', '/plan.md', null, {})
      expect(task.stages.profile_collection).toEqual({
        status: 'pending',
        started_at: null,
        completed_at: null,
      })
    })

    it('defaultRun exposes profile_collection_completed_at null by default', () => {
      const run = defaultRun('R')
      expect(run.profile_collection_completed_at).toBeNull()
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

    it('merges new knowledge stages into existing task.json that lacks them (backwards compat)', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'wf-test-compat-'))
      try {
        // Simulate an old task.json without knowledge stages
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
            learning: { status: 'pending', started_at: null, completed_at: null },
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
        // New stages added by default merge
        expect(state.task.stages.knowledge_retrieval).toBeDefined()
        expect(state.task.stages.knowledge_retrieval.status).toBe('pending')
        expect(state.task.stages.knowledge_injection).toBeDefined()
        expect(state.task.stages.knowledge_injection.status).toBe('pending')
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
