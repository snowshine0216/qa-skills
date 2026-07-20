/**
 * Subprocess smoke tests for the v2 review loop's fail-closed + `review_exhausted`
 * behavior (Task 5, ADR 0024 decision 10 / plan D9). These exercise the REAL
 * runStage.mjs main-guard code path via spawnSync, on a synthetic but exact-shaped
 * v2 fixture set (coverage_execution_manifest.json + matching test_progress.md +
 * qa_plan_input.md) — vi.mock is not used (mocks do not cross process boundaries).
 *
 * Pure decision-helper coverage (all decideReviewExhaustion branches, including the
 * non-waivability invariant in isolation) lives in reviewExhaustionDecision.test.mjs.
 * This file proves the same invariants hold in the actual wired-up loop:
 *   (a) unparseable review output is an ERROR, never a silent PASS
 *   (b) non-interactive runs STOP at exhaustion — no auto-proceed
 *   (c) a deterministic gate violation is never waivable, even when the operator
 *       (or a forged result file) asks for proceed-at-risk
 *   (d) a clean proceed-at-risk records an audited waiver with manifest_hash + review_hash
 */
import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { defaultTask, defaultRun } from '../lib/workflowState.mjs'

// Narrowest possible boundary mock for the 4.3 regression below: node:fs/promises is
// passed through verbatim EXCEPT unlink of review_exhaustion_result.json, which reports
// a non-ENOENT failure. Only the one in-process test imports runStage.mjs; every other
// test here spawns a real subprocess, where this mock has no effect.
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal()
  const unlink = async (path, ...rest) => {
    if (String(path).endsWith('review_exhaustion_result.json')) {
      const err = new Error(`EBUSY: resource busy or locked, unlink '${path}'`)
      err.code = 'EBUSY'
      throw err
    }
    return actual.unlink(path, ...rest)
  }
  return { ...actual, default: { ...actual.default, unlink }, unlink }
})

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../lib/runStage.mjs')
const NODE = process.execPath

const MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'Metric data type formatting', priority: 'P1' }],
  execution_units: [
    { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
  ],
  checks: [
    { check_id: 'chk-1', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture', coverage_depth: 'master', status_kind: 'required' },
  ],
  dependencies: [],
  expected_counts: { source_scenarios: 1, browser_units: 1, unsupported_units: 0, master_units: 1, secondary_units: 0, checks: 1 },
  content_hash: 'manifest-hash-abc123',
}

const SOURCE_PLAN_MD = `QA Plan

- Metric
    - Data type
        - Metric data type formatting <P1>
            - Change the metric data type to Date
                - The value renders as a date
`

function testProgressMd({ fixture = 'QA-Fixture' } = {}) {
  return `# Test Progress — TEST

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Pending: 1

## Unsupported Execution Units

(none)

## Scenarios

<!-- unit: scenario-01--Library-Report--authoring -->
### scenario-01--Library-Report--authoring — Metric data type formatting (Library-Report/authoring)
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** ${fixture}
**Depends on:** (none)

**Setup:**
1. [ ] Navigate to the fixture and set the metric data type to Date

**Checks:**
- [ ] \`chk-1\` metric-data-type = Date (fixture: QA-Fixture)
`
}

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
    "mode_projection_quality": "Unclear",
    "skip_justification": "Missing",
    "object_inventory": "Missing",
    "step_specificity": "Vague",
    "dependency_ordering": "Unknown",
    "environment_accuracy": "Wrong",
    "env_slot_specificity": "Missing"
  }
}
\`\`\`
`

const UNPARSEABLE_REVIEW_RESULT = `# Review

This is just prose. No JSON block anywhere in this output.
`

function makeReviewInProgressTask(runId, { iteration = 0, skipConfirm = false } = {}) {
  const base = defaultTask(runId, '', 'https://example.com', 'testuser', { skip_confirm: skipConfirm })
  return {
    ...base,
    status: 'in_progress',
    review_iteration: iteration,
    flags: { ...base.flags, skip_confirm: skipConfirm },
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

// Writes a complete v2 run dir: manifest, test_progress.md (exact-match by default),
// source qa_plan_input.md, task.json (review in_progress at `iteration`), run.json.
function writeV2RunDir(runId, { iteration, skipConfirm = false, reviewResultMd, testProgressFixture, exhaustionResult } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'reviewExhaustion-test-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })

  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(MANIFEST, null, 2))
  writeFileSync(join(runDir, 'test_progress.md'), testProgressMd(testProgressFixture))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), SOURCE_PLAN_MD)
  if (reviewResultMd !== undefined) {
    writeFileSync(join(runDir, 'review_result.md'), reviewResultMd)
  }
  if (exhaustionResult !== undefined) {
    writeFileSync(join(runDir, 'review_exhaustion_result.json'), JSON.stringify(exhaustionResult))
  }

  const task = makeReviewInProgressTask(runId, { iteration, skipConfirm })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/test-st-run-dir' }))
  return runDir
}

function runReviewStage(runDir, envOverrides = {}) {
  return spawnSync(NODE, [RUNSTAGE_PATH, 'review', runDir], {
    env: { ...process.env, ...envOverrides },
    timeout: 15000,
  })
}

describe('review loop — fail-closed on unparseable output', () => {
  it('unparseable review output at iteration 0 is treated as an ERROR (resets for rewrite), never a silent PASS', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-01', { iteration: 0, reviewResultMd: UNPARSEABLE_REVIEW_RESULT })
    try {
      const result = runReviewStage(runDir)
      expect(result.stderr?.toString() || '').not.toMatch(/UnhandledPromiseRejection/)
      expect(result.status).toBe(0)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      // Never silently completed as PASS.
      expect(savedTask.stages.review.status).not.toBe('completed')
      expect(savedTask.stages.review.status).toBe('pending') // reset for rewrite
      expect(savedTask.review_iteration).toBe(1)
      expect(existsSync(join(runDir, 'review_feedback.md'))).toBe(true)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('unparseable review output at iteration 3 routes to exhaustion, never a silent PASS', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-02', { iteration: 3, reviewResultMd: UNPARSEABLE_REVIEW_RESULT })
    try {
      const result = runReviewStage(runDir)
      expect(result.status).toBe(0)
      const stdout = result.stdout?.toString() || ''
      expect(stdout).toMatch(/SPAWN_MANIFEST:/)

      const manifestPath = join(runDir, 'spawn_manifest_review_exhaustion.json')
      expect(existsSync(manifestPath)).toBe(true)
      const spawnManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
      expect(spawnManifest.verdict).toBe('UNPARSEABLE')

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.review.status).not.toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('review loop — non-interactive exhaustion stops', () => {
  it('a non-interactive run (skip_confirm) at iteration 3 STOPS with a non-zero exit — no auto-proceed', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-03', { iteration: 3, skipConfirm: true, reviewResultMd: FAIL_REVIEW_RESULT })
    try {
      const result = runReviewStage(runDir)
      expect(result.status).not.toBe(0)
      expect((result.stderr?.toString() || '') + (result.stdout?.toString() || '')).toMatch(/review_exhausted/)

      // No state mutation to completed, no spawn manifest, no waiver.
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.review.status).not.toBe('completed')
      expect(existsSync(join(runDir, 'spawn_manifest_review_exhaustion.json'))).toBe(false)
      expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('review loop — deterministic gate violations are never waivable', () => {
  it('a wrong_fixture gate violation blocks the run even when the operator already answered proceed_at_risk', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-04', {
      iteration: 3,
      skipConfirm: false,
      reviewResultMd: FAIL_REVIEW_RESULT,
      testProgressFixture: { fixture: 'Wrong-Fixture' }, // wrong_fixture violation vs. manifest
      exhaustionResult: { choice: 'proceed_at_risk', operator: 'harry' },
    })
    try {
      const result = runReviewStage(runDir)
      expect(result.status).toBe(0)

      // The deterministic gate runs BEFORE the exhaustion-choice handler even looks at
      // the result file — it must reset for regeneration, never honor the waiver.
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.test_plan.status).toBe('pending')
      expect(savedTask.stages.review.status).toBe('pending')
      expect(savedTask.stages.review.status).not.toBe('completed')

      expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(false)
      const feedback = readFileSync(join(runDir, 'review_feedback.md'), 'utf8')
      expect(feedback).toMatch(/non-waivable/)
      expect(feedback).toContain('wrong_fixture')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('the pure decision helper also refuses proceed_at_risk directly when gateOk is false (belt and braces)', async () => {
    const { decideReviewExhaustion } = await import('../lib/reviewExhaustion.mjs')
    const decision = decideReviewExhaustion({ skipConfirm: false, gateOk: false, choice: 'proceed_at_risk' })
    expect(decision.action).toBe('stop')
  })
})

describe('review loop — proceed-at-risk records an audited waiver', () => {
  it('a clean gate + operator proceed_at_risk completes the stage and persists manifest_hash + review_hash', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-05', {
      iteration: 3,
      skipConfirm: false,
      reviewResultMd: FAIL_REVIEW_RESULT, // exact-match projection — gate is clean
      exhaustionResult: { choice: 'proceed_at_risk', operator: 'harry' },
    })
    try {
      const result = runReviewStage(runDir)
      expect(result.status).toBe(0)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.review.status).toBe('completed')

      const waiverPath = join(runDir, 'review_waiver.json')
      expect(existsSync(waiverPath)).toBe(true)
      const waiver = JSON.parse(readFileSync(waiverPath, 'utf8'))
      expect(waiver.operator).toBe('harry')
      expect(waiver.manifest_hash).toBe('manifest-hash-abc123')
      expect(typeof waiver.review_hash).toBe('string')
      expect(waiver.review_hash.length).toBeGreaterThan(0)
      expect(Array.isArray(waiver.findings)).toBe(true)
      expect(waiver.findings.length).toBeGreaterThan(0)
      expect(waiver.findings.every((f) => 'criterion_id' in f && 'score' in f && 'finding' in f)).toBe(true)
      expect(typeof waiver.timestamp).toBe('string')

      // review_exhaustion_result.json is consumed, not left behind.
      expect(existsSync(join(runDir, 'review_exhaustion_result.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('operator choosing "retry_batch" resets for another 3-round batch instead of stopping or proceeding', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-06', {
      iteration: 3,
      skipConfirm: false,
      reviewResultMd: FAIL_REVIEW_RESULT,
      exhaustionResult: { choice: 'retry_batch', operator: 'harry' },
    })
    try {
      const result = runReviewStage(runDir)
      expect(result.status).toBe(0)

      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.test_plan.status).toBe('pending')
      expect(savedTask.stages.review.status).toBe('pending')
      expect(savedTask.review_iteration).toBe(0)
      expect(savedTask.review_batches_granted).toBe(1)
      expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('operator choosing "stop" stops with a non-zero exit and no waiver', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-07', {
      iteration: 3,
      skipConfirm: false,
      reviewResultMd: FAIL_REVIEW_RESULT,
      exhaustionResult: { choice: 'stop', operator: 'harry' },
    })
    try {
      const result = runReviewStage(runDir)
      expect(result.status).not.toBe(0)
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.review.status).not.toBe('completed')
      expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

// P1 #374 4.3 — consuming review_exhaustion_result.json used to be
// `await unlink(resultPath).catch(() => {})`, a blanket catch that swallowed EVERY
// unlink failure, not just the benign "already gone" ENOENT. A real EACCES/EBUSY left
// the operator's answer file on disk to be silently re-consumed on the next resume,
// with nothing reported. Only ENOENT may be tolerated; anything else must propagate.
//
// Inducing a non-ENOENT unlink failure needs surgical precision: coarse mechanisms
// (a read-only run dir) fail earlier, in reconcileFromDisk's unconditional task.json
// write, and never reach the cleanup at all. So this one case runs IN-PROCESS with
// node:fs/promises passed through untouched except for unlink of that exact filename —
// the narrowest possible boundary mock. Every other test in this file stays a subprocess
// test, where the mock does not apply.
describe('review loop — a non-ENOENT result-cleanup failure is reported, not swallowed', () => {
  it('rejects with the EBUSY unlink error instead of silently completing the waiver', async () => {
    const { runReview } = await import('../lib/runStage.mjs')
    const { loadState } = await import('../lib/workflowState.mjs')

    const runDir = writeV2RunDir('REVIEW-EXH-09', {
      iteration: 3,
      skipConfirm: false,
      reviewResultMd: FAIL_REVIEW_RESULT, // exact-match projection — gate is clean
      exhaustionResult: { choice: 'proceed_at_risk', operator: 'harry' },
    })
    try {
      const state = await loadState(runDir, { runId: 'REVIEW-EXH-09', qaPlanPath: '', envs: null })

      await expect(runReview(state, { runDir })).rejects.toMatchObject({ code: 'EBUSY' })

      // Fail closed: the operator's answer file is still on disk and the stage did NOT
      // complete behind a cleanup failure it never reported.
      expect(existsSync(join(runDir, 'review_exhaustion_result.json'))).toBe(true)
      expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('still tolerates ENOENT — an already-consumed result file does not break the waiver path', () => {
    const runDir = writeV2RunDir('REVIEW-EXH-10', {
      iteration: 3,
      skipConfirm: false,
      reviewResultMd: FAIL_REVIEW_RESULT,
      exhaustionResult: { choice: 'proceed_at_risk', operator: 'harry' },
    })
    try {
      const result = runReviewStage(runDir)
      expect(result.status).toBe(0)
      expect(existsSync(join(runDir, 'review_exhaustion_result.json'))).toBe(false)

      // Re-running with the file already gone must not surface an ENOENT — the stage
      // simply re-reads its now-completed state.
      const second = runReviewStage(runDir)
      expect(second.status).toBe(0)
      expect((second.stderr?.toString() || '')).not.toMatch(/ENOENT/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('review loop — v1 runs are unaffected (no manifest -> gate is a no-op)', () => {
  it('a v1 run (no coverage_execution_manifest.json) skips the gate entirely', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'reviewExhaustion-v1-test-'))
    try {
      mkdirSync(join(runDir, 'context'), { recursive: true })
      writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Test (P1)\n**Status:** ⏳ Pending\n')
      const FAIL_V1 = FAIL_REVIEW_RESULT
      writeFileSync(join(runDir, 'review_result.md'), FAIL_V1)
      const task = makeReviewInProgressTask('REVIEW-EXH-08', { iteration: 0 })
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun('REVIEW-EXH-08'), strategy_test_run_dir: '/tmp/test-st-run-dir' }))

      const result = runReviewStage(runDir)
      expect(result.status).toBe(0)
      expect(existsSync(join(runDir, 'review_feedback.md'))).toBe(true)
      const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(savedTask.stages.test_plan.status).toBe('pending')
      expect(savedTask.review_iteration).toBe(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
