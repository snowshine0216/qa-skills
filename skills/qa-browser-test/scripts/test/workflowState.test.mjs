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
} from '../lib/workflowState.mjs'

describe('workflowState', () => {
  describe('STAGE_ORDER', () => {
    it('has 8 stages in correct order', () => {
      expect(STAGE_ORDER).toEqual([
        'init',
        'prerequisite_analysis',
        'dependency_classification',
        'test_plan',
        'review',
        'object_creation',
        'execution',
        'learning',
      ])
    })
  })

  describe('defaultTask', () => {
    it('creates a task with all stages pending', () => {
      const task = defaultTask('BCIN-2681', '/path/plan.md', 'https://env.com', 'user1', {
        createObjects: false,
        headless: true,
      })
      expect(task.run_id).toBe('BCIN-2681')
      expect(task.qa_plan_path).toBe('/path/plan.md')
      expect(task.env_url).toBe('https://env.com')
      expect(task.user).toBe('user1')
      expect(task.flags.create_objects).toBe(false)
      expect(task.flags.headless).toBe(true)
      expect(task.stages.init.status).toBe('pending')
      expect(task.stages.test_plan.status).toBe('pending')
      expect(task.stages.review.status).toBe('pending')
      expect(task.stages.execution.status).toBe('pending')
      expect(task.stages.learning.status).toBe('pending')
      expect(task.scenarios).toEqual([])
      expect(task.status).toBe('pending')
    })

    it('sets object_creation to pending by default (classification determines skip)', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      expect(task.stages.object_creation.status).toBe('pending')
    })

    it('includes dependency_classification stage as pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      expect(task.stages.dependency_classification).toBeDefined()
      expect(task.stages.dependency_classification.status).toBe('pending')
    })

    it('includes timestamps', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      expect(task.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
      expect(task.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    })

    it('includes review_iteration defaulting to 0', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      expect(task.review_iteration).toBe(0)
    })

    it('includes prerequisite_analysis stage as pending', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      expect(task.stages.prerequisite_analysis).toBeDefined()
      expect(task.stages.prerequisite_analysis.status).toBe('pending')
    })

    it('includes empty prerequisites array', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      expect(task.prerequisites).toEqual([])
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

    it('includes prerequisite_analysis_completed_at as null', () => {
      const run = defaultRun('X')
      expect(run.prerequisite_analysis_completed_at).toBeNull()
    })

    it('includes dependency_classification_completed_at as null', () => {
      const run = defaultRun('X')
      expect(run.dependency_classification_completed_at).toBeNull()
    })
  })

  describe('updateStageStatus', () => {
    it('returns new task with updated stage status', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      const updated = updateStageStatus(task, 'init', 'completed')
      expect(updated.stages.init.status).toBe('completed')
      expect(updated.stages.init.completed_at).toBeTruthy()
      // Original unchanged
      expect(task.stages.init.status).toBe('pending')
    })

    it('sets started_at on in_progress', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      const updated = updateStageStatus(task, 'test_plan', 'in_progress')
      expect(updated.stages.test_plan.status).toBe('in_progress')
      expect(updated.stages.test_plan.started_at).toBeTruthy()
    })
  })

  describe('updateScenarioStatus', () => {
    it('updates scenario in the scenarios array', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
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
    it('returns true when learning stage is completed', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      const done = updateStageStatus(task, 'learning', 'completed')
      expect(isRunCompleted(done)).toBe(true)
    })

    it('returns false when learning stage is not completed', () => {
      const task = defaultTask('X', '/p', 'http://u', 'u', { createObjects: false, headless: true })
      expect(isRunCompleted(task)).toBe(false)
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
          flags: { createObjects: false, headless: true },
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
          flags: { createObjects: false, headless: true },
        })
        const updatedTask = updateStageStatus(state.task, 'init', 'completed')
        await saveState({ ...state, task: updatedTask })

        const reloaded = await loadState(dir, {
          runId: 'BCIN-5678',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { createObjects: false, headless: true },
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
        // First run: complete init
        const state1 = await loadState(dir, {
          runId: 'BCIN-RES',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { createObjects: false, headless: true },
        })
        const updated1 = updateStageStatus(state1.task, 'init', 'completed')
        await saveState({ ...state1, task: updated1 })

        // Resume: load again
        const state2 = await loadState(dir, {
          runId: 'BCIN-RES',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { createObjects: false, headless: true },
        })
        expect(state2.task.stages.init.status).toBe('completed')
        expect(state2.task.stages.test_plan.status).toBe('pending')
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
          flags: { createObjects: false, headless: true },
        })
        expect(state.task.review_iteration).toBe(0)

        const updatedTask = { ...state.task, review_iteration: 2 }
        await saveState({ ...state, task: updatedTask })

        const reloaded = await loadState(dir, {
          runId: 'BCIN-REV',
          qaPlanPath: '/plan.md',
          envUrl: 'http://test.com',
          user: 'u',
          flags: { createObjects: false, headless: true },
        })
        expect(reloaded.task.review_iteration).toBe(2)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})
