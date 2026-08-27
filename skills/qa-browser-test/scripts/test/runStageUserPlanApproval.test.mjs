/**
 * Integration tests for the user_plan_approval stage, driven through runStage.mjs (still
 * the CLI entrypoint) and implemented in pipeline/userPlanApprovalStage.mjs.
 *
 * Tests cover:
 *   1. skip_confirm = true → stage auto-completes, no SPAWN_MANIFEST emitted
 *   2. skip_confirm via env var → same as flag
 *   3. First entry (stage pending) → emits SPAWN_MANIFEST with type 'user_plan_approval'
 *   4. Stage in_progress, no approval result → re-emits SPAWN_MANIFEST
 *   5. Stage in_progress, approved: true → stage completes
 *   6. Stage in_progress, approved: false + feedback → writes review_feedback.md,
 *      resets test_plan + review to pending, emits SPAWN_MANIFEST with type 'user_plan_revision',
 *      increments user_plan_approval_iteration
 *   7. Multiple feedback iterations: user_plan_approval_iteration accumulates
 *
 * Isolation strategy:
 *   - Each test uses a real mkdtempSync temp dir (cleaned up in finally blocks)
 *   - Tests drive runStage.mjs via spawnResilient (subprocess tests)
 *   - vi.mock is NOT used — mocks do not cross process boundaries in spawnResilient tests
 */

import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { sha256Bytes } from '../../../../lib/canonical-json.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const NODE = process.execPath

const PLAN_CONTENT = '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Login (P1)\n**Status:** ⏳ Pending\n'

function makeTask(runId, approvalStatus = 'pending', iteration = 0, skipConfirm = false) {
  const base = defaultTask(runId, '', 'https://example.com', 'testuser')
  return {
    ...base,
    status: 'in_progress',
    user_plan_approval_iteration: iteration,
    flags: { headless: true, skip_confirm: skipConfirm },
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      knowledge_retrieval: { status: 'completed', started_at: null, completed_at: null },
      dependency_classification: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      user_plan_approval: { status: approvalStatus, started_at: null, completed_at: null },
    },
  }
}

function setupDir(runId, taskOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-user-approval-test-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'test_progress.md'), PLAN_CONTENT)
  const task = { ...makeTask(runId), ...taskOverrides }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/st-stub' }))
  return runDir
}


describe('runStage — user_plan_approval', () => {
  it('skip_confirm flag: stage auto-completes with no SPAWN_MANIFEST', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'upa-skip-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'test_progress.md'), PLAN_CONTENT)
      const task = makeTask('UPA-SKIP-01', 'pending', 0, true)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('UPA-SKIP-01'), strategy_test_run_dir: '/tmp/st-stub' }))

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'user_plan_approval', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
      })

      expect(result.stderr?.toString()).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const stdout = result.stdout?.toString() || ''
      expect(stdout).not.toMatch(/^SPAWN_MANIFEST:/m)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.user_plan_approval.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('QA_BROWSER_SKIP_CONFIRM env var: stage auto-completes', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'upa-envskip-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'test_progress.md'), PLAN_CONTENT)
      const task = makeTask('UPA-ENVSKIP-01', 'pending', 0, false)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('UPA-ENVSKIP-01'), strategy_test_run_dir: '/tmp/st-stub' }))

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'user_plan_approval', runDir], {
        env: { ...process.env, QA_BROWSER_SKIP_CONFIRM: 'true' },
        timeout: NODE_TIMEOUT_MS,
      })

      expect(result.stderr?.toString()).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const stdout = result.stdout?.toString() || ''
      expect(stdout).not.toMatch(/^SPAWN_MANIFEST:/m)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.user_plan_approval.status).toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('first entry (stage pending) → emits SPAWN_MANIFEST, stage becomes in_progress, manifest type is user_plan_approval', { timeout: 45000 }, () => {
    const runDir = setupDir('UPA-FIRST-01')
    try {
      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'user_plan_approval', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
      })

      expect(result.stderr?.toString()).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/^SPAWN_MANIFEST:/m)

      const manifestPath = stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)?.[1]?.trim()
      expect(manifestPath).toBeTruthy()
      expect(existsSync(manifestPath)).toBe(true)

      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.type).toBe('user_plan_approval')
      // Boundary (Task 5): test_plan_path must point at the immutable content-addressed
      // snapshot (derived/test_progress.<sha256>.md), never the mutable root file —
      // snapshot_path/snapshot_sha256 are the same materializer's canonical fields.
      expect(manifest.test_plan_path).toMatch(/derived[\\/]test_progress\.[0-9a-f]{64}\.md$/)
      expect(manifest.snapshot_path).toBe(manifest.test_plan_path)
      expect(manifest.snapshot_sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(existsSync(manifest.test_plan_path)).toBe(true)
      expect(manifest.iteration).toBe(0)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.user_plan_approval.status).toBe('in_progress')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('stage in_progress, no approval result → re-emits SPAWN_MANIFEST with user_plan_approval type', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'upa-reemit-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'test_progress.md'), PLAN_CONTENT)
      const task = makeTask('UPA-REEMIT-01', 'in_progress', 0)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('UPA-REEMIT-01'), strategy_test_run_dir: '/tmp/st-stub' }))
      // No user_approval_result.json written

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'user_plan_approval', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
      })

      expect(result.status).toBe(0)
      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/^SPAWN_MANIFEST:/m)

      const manifestPath = stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)?.[1]?.trim()
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.type).toBe('user_plan_approval')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('approved: true → stage completes, no SPAWN_MANIFEST', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'upa-approved-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'test_progress.md'), PLAN_CONTENT)
      const task = makeTask('UPA-APPROVED-01', 'in_progress', 0)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('UPA-APPROVED-01'), strategy_test_run_dir: '/tmp/st-stub' }))
      writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({ approved: true }))

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'user_plan_approval', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
      })

      expect(result.stderr?.toString()).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const stdout = result.stdout?.toString() || ''
      expect(stdout).not.toMatch(/^SPAWN_MANIFEST:/m)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.user_plan_approval.status).toBe('completed')

      // Approval result file must be consumed
      expect(existsSync(join(runDir, 'user_approval_result.json'))).toBe(false)

      // Task 16: a successful approval is audit-bound to the digest it approved —
      // the v1 snapshot is the raw file content (no re-derivation), so its sha256
      // is directly computable here.
      expect(savedTask.user_plan_approved_snapshot_sha256).toBe(sha256Bytes(PLAN_CONTENT))
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('approved: false + feedback → writes review_feedback.md, resets test_plan + review, emits user_plan_revision manifest', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'upa-feedback-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'test_progress.md'), PLAN_CONTENT)
      const task = makeTask('UPA-FEEDBACK-01', 'in_progress', 0)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('UPA-FEEDBACK-01'), strategy_test_run_dir: '/tmp/st-stub' }))
      writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({
        approved: false,
        feedback: 'Add a scenario for the logout flow. Steps should be more specific.',
      }))

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'user_plan_approval', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
      })

      expect(result.stderr?.toString()).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/^SPAWN_MANIFEST:/m)

      // Manifest must be user_plan_revision
      const manifestPath = stdout.match(/^SPAWN_MANIFEST:\s*(.+)$/m)?.[1]?.trim()
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.type).toBe('user_plan_revision')
      expect(manifest.iteration).toBe(1)

      // review_feedback.md must contain user feedback
      expect(existsSync(join(runDir, 'review_feedback.md'))).toBe(true)
      const feedbackContent = readFileSync(join(runDir, 'review_feedback.md'), 'utf8')
      expect(feedbackContent).toContain('logout flow')

      // Archived feedback file must exist
      expect(existsSync(join(runDir, 'user_feedback_iteration_1.md'))).toBe(true)

      // Approval result consumed
      expect(existsSync(join(runDir, 'user_approval_result.json'))).toBe(false)

      // test_plan and review must be reset to pending
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.test_plan.status).toBe('pending')
      expect(savedTask.stages.review.status).toBe('pending')
      expect(savedTask.user_plan_approval_iteration).toBe(1)
      expect(savedTask.stages.user_plan_approval.status).toBe('in_progress')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('second feedback iteration: user_plan_approval_iteration increments to 2', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'upa-iter2-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'test_progress.md'), PLAN_CONTENT)
      // Start at iteration 1 (prior feedback already happened)
      const task = makeTask('UPA-ITER2-01', 'in_progress', 1)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('UPA-ITER2-01'), strategy_test_run_dir: '/tmp/st-stub' }))
      writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({
        approved: false,
        feedback: 'Still missing edge cases.',
      }))

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'user_plan_approval', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
      })

      expect(result.status).toBe(0)

      const manifestPath = result.stdout?.toString().match(/^SPAWN_MANIFEST:\s*(.+)$/m)?.[1]?.trim()
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.type).toBe('user_plan_revision')
      expect(manifest.iteration).toBe(2)

      expect(existsSync(join(runDir, 'user_feedback_iteration_2.md'))).toBe(true)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.user_plan_approval_iteration).toBe(2)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
