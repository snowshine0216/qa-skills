/**
 * Integration tests for the FAIL → feedback → reset review loop in runStage.mjs.
 *
 * Tests cover:
 *   1. FAIL result with iterations < 3 → writes review_feedback.md, resets stage statuses
 *   2. FAIL result at iteration 3 (max) → proceeds to completed, no reset
 *   3. PASS result → stage moves to completed, no reset
 *
 * Isolation strategy:
 *   - Each test uses a real mkdtempSync temp dir (cleaned up in finally blocks)
 *   - Tests drive runStage.mjs via spawnSync (subprocess tests)
 *   - Pre-writes review_result.md with fixture content (simulates reviewer subagent output)
 *   - vi.mock is NOT used — mocks do not cross process boundaries in spawnSync tests
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const NODE = process.execPath

// Fixture: FAIL review result markdown (scores all 3 → weighted average = 3 → FAIL)
// Rubric ids match Task 5's qualitative-only set (coverage_completeness was replaced
// by the deterministic gate — reviewRubrics.mjs).
const FAIL_REVIEW_RESULT = `## Review

\`\`\`json
{
  "scores": {
    "iteration_execution_quality": 3,
    "mode_projection_quality": 3,
    "skip_justification": 3,
    "object_inventory": 3,
    "step_specificity": 3,
    "dependency_ordering": 3,
    "environment_accuracy": 3,
    "env_slot_specificity": 3
  },
  "findings": {
    "iteration_execution_quality": "Actions do not reference the declared value",
    "mode_projection_quality": "Master/secondary distinction not explained",
    "skip_justification": "No justification provided",
    "object_inventory": "No objects listed",
    "step_specificity": "Steps too vague",
    "dependency_ordering": "Unknown",
    "environment_accuracy": "Wrong URLs",
    "env_slot_specificity": "No slot references"
  }
}
\`\`\`
`

// Fixture: PASS review result markdown (scores all 9)
const PASS_REVIEW_RESULT = `## Review

\`\`\`json
{
  "scores": {
    "iteration_execution_quality": 9,
    "mode_projection_quality": 9,
    "skip_justification": 9,
    "object_inventory": 9,
    "step_specificity": 9,
    "dependency_ordering": 9,
    "environment_accuracy": 9,
    "env_slot_specificity": 9
  },
  "findings": {
    "iteration_execution_quality": "Every action targets its declared value",
    "mode_projection_quality": "Master/secondary distinction is clear",
    "skip_justification": "All justified",
    "object_inventory": "Complete",
    "step_specificity": "Detailed steps",
    "dependency_ordering": "Correct",
    "environment_accuracy": "Matches",
    "env_slot_specificity": "Slots referenced correctly"
  }
}
\`\`\`
`

function makeReviewInProgressTask(runId, iteration = 0) {
  const base = defaultTask(runId, '', 'https://example.com', 'testuser')
  return {
    ...base,
    status: 'in_progress',
    review_iteration: iteration,
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'in_progress', started_at: null, completed_at: null },
      object_creation: { status: 'skipped', started_at: null, completed_at: null },
      execution: { status: 'pending', started_at: null, completed_at: null },
      learning: { status: 'pending', started_at: null, completed_at: null },
    },
  }
}

describe('runStage — review loop (FAIL → feedback → reset)', () => {
  it('FAIL result with iteration 0 → writes review_feedback.md and resets test_plan + review to pending', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-review-loop-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })

      // Pre-write test_progress.md (review stage needs to read it)
      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')

      // Pre-write FAIL review result (simulates reviewer subagent output)
      writeFileSync(join(runDir, 'review_result.md'), FAIL_REVIEW_RESULT)

      // Write task.json with review = in_progress, iteration = 0
      const task = makeReviewInProgressTask('REVIEW-LOOP-01', 0)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('REVIEW-LOOP-01'), strategy_test_run_dir: '/tmp/test-st-run-dir' }))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'review', runDir], {
        env: { ...process.env },
        timeout: 15000,
      })

      const stderr = result.stderr?.toString() || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      // review_feedback.md must be written
      expect(existsSync(join(runDir, 'review_feedback.md'))).toBe(true)
      const feedback = readFileSync(join(runDir, 'review_feedback.md'), 'utf8')
      expect(feedback).toContain('FAIL')
      expect(feedback).toContain('Failing Criteria')

      // task.json must show test_plan and review reset to pending
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.test_plan.status).toBe('pending')
      expect(savedTask.stages.review.status).toBe('pending')
      expect(savedTask.review_iteration).toBe(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Task 5 (ADR 0024 decision 10 / plan D9): the old "iteration >= 3 auto-proceeds"
  // behavior is exactly the bug this task fixes. An interactive run (no skip_confirm)
  // now emits a `review_exhausted` operator-choice prompt instead of silently
  // completing — see reviewExhaustion.test.mjs for the full choice-handling flow
  // (retry_batch / proceed_at_risk / stop) and the non-interactive-stops case.
  it('FAIL result at max iterations (3), interactive → emits review_exhausted prompt, does NOT auto-complete', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-review-max-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })

      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')
      writeFileSync(join(runDir, 'review_result.md'), FAIL_REVIEW_RESULT)

      // iteration = 3 → exhausted; task.flags.skip_confirm is false (interactive)
      const task = makeReviewInProgressTask('REVIEW-LOOP-02', 3)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('REVIEW-LOOP-02'), strategy_test_run_dir: '/tmp/test-st-run-dir' }))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'review', runDir], {
        env: { ...process.env, QA_BROWSER_SKIP_CONFIRM: 'false' },
        timeout: 15000,
      })

      const stderr = result.stderr?.toString() || ''
      const stdout = result.stdout?.toString() || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)
      expect(stdout).toMatch(/SPAWN_MANIFEST:/)

      // The exhaustion-choice manifest must be written, describing all three choices.
      const manifestPath = join(runDir, 'spawn_manifest_review_exhaustion.json')
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.type).toBe('review_exhausted')
      expect(manifest.choices).toEqual(['retry_batch', 'proceed_at_risk', 'stop'])

      // No silent auto-proceed: review must NOT be marked completed by this call.
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.review.status).not.toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('PASS result → stage completed, review_feedback.md not written', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-review-pass-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })

      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')
      writeFileSync(join(runDir, 'review_result.md'), PASS_REVIEW_RESULT)

      const task = makeReviewInProgressTask('REVIEW-LOOP-03', 0)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('REVIEW-LOOP-03'), strategy_test_run_dir: '/tmp/test-st-run-dir' }))

      const result = spawnSync(NODE, [RUNSTAGE_PATH, 'review', runDir], {
        env: { ...process.env },
        timeout: 15000,
      })

      const stderr = result.stderr?.toString() || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      // No feedback file for PASS
      expect(existsSync(join(runDir, 'review_feedback.md'))).toBe(false)

      // task.json must show review as completed
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.review.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
