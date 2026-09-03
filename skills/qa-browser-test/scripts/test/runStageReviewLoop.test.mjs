/**
 * Integration tests for the FAIL → feedback → reset review loop, driven through
 * runStage.mjs (still the CLI entrypoint) and implemented across review/'s modules.
 *
 * Tests cover:
 *   1. FAIL result with iterations < 3 → writes review_feedback.md, resets stage statuses
 *   2. FAIL result at iteration 3 (max) → proceeds to completed, no reset
 *   3. PASS result → stage moves to completed, no reset
 *
 * Isolation strategy:
 *   - Each test uses a real mkdtempSync temp dir (cleaned up in finally blocks)
 *   - Tests drive runStage.mjs via spawnResilient (subprocess tests)
 *   - Pre-writes review_result.md with fixture content (simulates reviewer subagent output)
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
import { localApplicableRubrics, headerApplicableRubrics } from '../lib/review/reviewRubrics.mjs'

// Budgets below are RUNTIME-MEASURED, not read off the source: an instrumented
// full-suite run recorded the spawns each test actually makes, which is the only
// way to count children reached through a helper or inside a loop. Each is
// sum(spawns x MAX_ATTEMPTS x that spawn's timeout) + SETUP_HEADROOM_MS — the rule
// test-support/spawnResilient.mjs states and lib/spawnTimeoutBudget.mjs enforces,
// now including spawns reached through a helper and repeated by a loop.
//
// 3 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const THREE_SPAWN_BUDGET_MS = 125000
// 6 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const SIX_SPAWN_BUDGET_MS = 245000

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

// ── Task 14: coverage-contract v2 delegates to the sharded review stage ─────
//
// Drives the ACTUAL runStage.mjs `test_plan` then `review` stages via subprocess
// (spawnResilient — mocks don't cross process boundaries), reusing the SAME v2 fixture
// runStageTestPlanV2Dispatch.test.mjs / coverageContractE2E.test.mjs already
// validated end-to-end (a hand-authored manifest disconnected from its own source
// plan text would fail the deterministic coverage gate before review is ever
// reached — this fixture's plan/manifest pair is generated together and known
// consistent).
const FIXTURE_DIR = join(SCRIPT_DIR, 'fixtures', 'coverage-contract-v2')
const V2_PLAN_MD = readFileSync(join(FIXTURE_DIR, 'inline_qa_plan.md'), 'utf8')
const V2_OBJECTS_TO_CREATE = JSON.parse(readFileSync(join(FIXTURE_DIR, 'objects_to_create.json'), 'utf8'))

function seedV2ReviewRunDir(runId) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-v2-review-delegate-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), V2_PLAN_MD)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'CC-V2-REVIEW', envs: {} }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(V2_OBJECTS_TO_CREATE))
  const baseTask = defaultTask(runId, '', null, {})
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ ...baseTask, status: 'in_progress' }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy-cc-v2-review' }))
  return runDir
}

function runStage(runDir, stage) {
  return spawnResilient(NODE, [RUNSTAGE_PATH, stage, runDir], { env: { ...process.env, QA_CLARIFICATION_LEGACY: '1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}

// Fill every unit's Setup placeholder in a staged shard file, exactly as the
// planner would — mirrors progressPlanningStage.test.mjs's fillSetup, generalized
// to every unit block in the file (this fixture's shards need every unit filled
// before the wave can complete).
function fillAllUnits(path) {
  const text = readFileSync(path, 'utf8')
  const filled = text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/g, '$11. [ ] Filled by test')
  writeFileSync(path, filled)
}

// Drives test_plan waves to completion via real subprocess invocations.
function completeV2TestPlan(runDir) {
  let result = runStage(runDir, 'test_plan')
  expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
  let wave = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_test_plan.json'), 'utf8'))
  for (const req of wave.requests) fillAllUnits(req.dispatch.args.output_file)

  result = runStage(runDir, 'test_plan')
  expect(result.status).toBe(0)
  expect(existsSync(join(runDir, 'test_progress', 'manifest.json'))).toBe(true)
}

describe('runStage — coverage-contract v2 review delegates to runShardedReviewStage', () => {
  it('dispatches a per-target (header + shard) JSON review manifest, never the v1 single-request Markdown review', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
    const runDir = seedV2ReviewRunDir('CC-V2-REVIEW-DELEGATE')
    try {
      completeV2TestPlan(runDir)

      const result = runStage(runDir, 'review')
      const stderr = result.stderr || ''
      expect(stderr).not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)

      const manifestPath = join(runDir, 'spawn_manifest_review.json')
      expect(existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(manifest.requests.length).toBeGreaterThanOrEqual(2) // header + at least one shard
      const targetIds = manifest.requests.map((r) => r.target_id).sort()
      expect(targetIds).toContain('header')
      for (const r of manifest.requests) {
        expect(r.dispatch.agentName).toBe('qa-test-reviewer')
        expect(r.dispatch.args.output_format).toBe('json')
        expect(r.dispatch.args.output_file).toContain(join('.staging', 'reviews', 'test-plan'))
      }
      // Never the v1 single-request shape, never the legacy root artifact.
      expect(manifest.requests.some((r) => r.dispatch.args.label === 'test-plan-review')).toBe(false)
      expect(existsSync(join(runDir, 'review_result.md'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// ── Post-review fix: rewriteRequests reconstruct from events.jsonl only ─────
//
// review_rewrite_requests.json (a redundant side file duplicating
// review_rewrite_requested events) was removed — loadPendingRewriteRequests now
// reads the events log directly. This drives a REAL multi-attempt rewrite cycle
// (review FAIL -> reset -> test_plan rewrite dispatch attempt 1 -> still-invalid
// staged content -> test_plan rewrite dispatch attempt 2) purely through
// subprocess invocations of runStage.mjs, proving retries survive with no side
// file ever created on disk.
function extractHashesFromPrompt(prompt) {
  const match = prompt.match(/"input_hashes":\s*(\{[\s\S]*?\n\s*\})/)
  return JSON.parse(match[1])
}

function buildPassingLocalResult(shardId, prompt) {
  const scores = Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 10]))
  return { target: { kind: 'shard', shard_id: shardId }, input_hashes: extractHashesFromPrompt(prompt), scores, findings: [], verdict: 'PASS' }
}

function buildFailingLocalResult(shardId, prompt) {
  const scores = Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 2]))
  const findings = [{ rubric_id: 'step_specificity', message: 'Setup step lacks selector detail', shard_id: shardId, unit_ids: [] }]
  return { target: { kind: 'shard', shard_id: shardId }, input_hashes: extractHashesFromPrompt(prompt), scores, findings, verdict: 'FAIL' }
}

function buildPassingHeaderResult(prompt) {
  const scores = Object.fromEntries(headerApplicableRubrics().map((r) => [r.id, 10]))
  return { target: { kind: 'header' }, input_hashes: extractHashesFromPrompt(prompt), scores, findings: [], verdict: 'PASS' }
}

function readReviewManifest(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'spawn_manifest_review.json'), 'utf8'))
}

function findReviewRequest(manifest, targetId) {
  return manifest.requests.find((r) => r.target_id === targetId)
}

describe('runStage — v2 rewriteRequests reconstruct from events.jsonl (no side file)', () => {
  it('a FAILing shard drives a real rewrite dispatch, then a SECOND rewrite attempt after an unresolved staged edit — review_rewrite_requests.json is never created', { timeout: SIX_SPAWN_BUDGET_MS }, () => {
    const runDir = seedV2ReviewRunDir('CC-V2-REWRITE-EVENTS')
    try {
      completeV2TestPlan(runDir)

      // Round 1: dispatch review for every target.
      let result = runStage(runDir, 'review')
      expect(result.status).toBe(0)
      let manifest = readReviewManifest(runDir)
      const shardTargetIds = manifest.requests.map((r) => r.target_id).filter((id) => id !== 'header')
      expect(shardTargetIds.length).toBeGreaterThan(0)
      const failingShardId = shardTargetIds[0]

      const headerReq = findReviewRequest(manifest, 'header')
      writeFileSync(headerReq.dispatch.args.output_file, JSON.stringify(buildPassingHeaderResult(headerReq.dispatch.args.task)))
      for (const targetId of shardTargetIds) {
        const req = findReviewRequest(manifest, targetId)
        const body = targetId === failingShardId
          ? buildFailingLocalResult(targetId, req.dispatch.args.task)
          : buildPassingLocalResult(targetId, req.dispatch.args.task)
        writeFileSync(req.dispatch.args.output_file, JSON.stringify(body))
      }

      const sideFilePath = join(runDir, 'review_rewrite_requests.json')
      expect(existsSync(sideFilePath)).toBe(false)

      // Settle: one shard FAILs -> rewrite_required (a normal return, not a spawn — no SPAWN_MANIFEST this call).
      result = runStage(runDir, 'review')
      expect(result.status).toBe(0)
      expect(result.stdout).not.toMatch(/SPAWN_MANIFEST:/)
      expect(existsSync(sideFilePath)).toBe(false) // never created

      let task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.test_plan.status).toBe('pending')
      expect(task.stages.review.status).toBe('pending')

      let events = JSON.parse(`[${readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').join(',')}]`)
      const rewriteRequestedEvents = events.filter((e) => e.kind === 'review_rewrite_requested' && e.shard_id === failingShardId)
      expect(rewriteRequestedEvents).toHaveLength(1)
      const requestId = rewriteRequestedEvents[0].request_id

      // test_plan rewrite dispatch attempt 1 — reconstructed purely from the
      // review_rewrite_requested event (no side file exists).
      result = runStage(runDir, 'test_plan')
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
      let planWave = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_test_plan.json'), 'utf8'))
      expect(planWave.requests).toHaveLength(1)
      expect(planWave.requests[0].shard_id).toBe(failingShardId)
      expect(planWave.requests[0].rewrite_request_id).toBe(requestId)
      expect(existsSync(sideFilePath)).toBe(false)

      // Leave the staged rewrite UNCHANGED (byte-identical to the checkout) — the
      // planner "did nothing" this attempt, so the shard stays pending and a
      // second test_plan call must dispatch attempt 2 for the SAME request.
      result = runStage(runDir, 'test_plan')
      expect(result.status).toBe(0)
      expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
      planWave = JSON.parse(readFileSync(join(runDir, 'spawn_manifest_test_plan.json'), 'utf8'))
      expect(planWave.requests).toHaveLength(1)
      expect(planWave.requests[0].rewrite_request_id).toBe(requestId)
      expect(existsSync(sideFilePath)).toBe(false)

      events = JSON.parse(`[${readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').join(',')}]`)
      const dispatchedEvents = events.filter((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === requestId)
      expect(dispatchedEvents.map((e) => e.attempt)).toEqual([1, 2])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('runStage — review loop (FAIL → feedback → reset)', () => {
  it('FAIL result with iteration 0 → writes review_feedback.md and resets test_plan + review to pending', { timeout: 45000 }, () => {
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

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'review', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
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
  it('FAIL result at max iterations (3), interactive → emits review_exhausted prompt, does NOT auto-complete', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-review-max-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })

      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')
      writeFileSync(join(runDir, 'review_result.md'), FAIL_REVIEW_RESULT)

      // iteration = 3 → exhausted; task.flags.skip_confirm is false (interactive)
      const task = makeReviewInProgressTask('REVIEW-LOOP-02', 3)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('REVIEW-LOOP-02'), strategy_test_run_dir: '/tmp/test-st-run-dir' }))

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'review', runDir], {
        env: { ...process.env, QA_BROWSER_SKIP_CONFIRM: 'false' },
        timeout: NODE_TIMEOUT_MS,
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

  it('PASS result → stage completed, review_feedback.md not written', { timeout: 45000 }, () => {
    const runDir = mkdtempSync(join(tmpdir(), 'runstage-review-pass-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })

      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')
      writeFileSync(join(runDir, 'review_result.md'), PASS_REVIEW_RESULT)

      const task = makeReviewInProgressTask('REVIEW-LOOP-03', 0)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('REVIEW-LOOP-03'), strategy_test_run_dir: '/tmp/test-st-run-dir' }))

      const result = spawnResilient(NODE, [RUNSTAGE_PATH, 'review', runDir], {
        env: { ...process.env },
        timeout: NODE_TIMEOUT_MS,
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
