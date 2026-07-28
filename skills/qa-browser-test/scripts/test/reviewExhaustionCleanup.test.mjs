/**
 * In-process coverage for the review_exhaustion_result.json cleanup fix (P1 #374 4.3,
 * review/reviewExhaustionHandlers.mjs's handleReviewExhausted):
 *
 *   await unlink(resultPath).catch((error) => {
 *     if (error.code !== 'ENOENT') throw error
 *   })
 *
 * Split out of reviewExhaustion.test.mjs (which is otherwise all subprocess smoke tests
 * via spawnSync — vi.mock does not cross process boundaries, so it cannot see this mock)
 * so that:
 *   (a) the file-wide node:fs/promises mock stays scoped to the handful of tests that
 *       actually need it, and
 *   (b) both branches of the catch are exercised from the SAME reachable state, proving
 *       neither one is a false pass:
 *         - a non-ENOENT failure (EBUSY) propagates and rejects runReview
 *         - ENOENT is tolerated and the waiver path still completes
 *
 * Both cases call the exported runReview directly (not through the CLI main guard) with
 * task.stages.review.status = 'in_progress' (never 'completed') so execution actually
 * reaches the unlink in review/reviewExhaustionHandlers.mjs's handleReviewExhausted
 * instead of short-circuiting at the
 * `if (task.stages.review.status === 'completed') return state` guard at the top of
 * review/reviewStage.mjs's runReview. (Line numbers deliberately omitted — the
 * citations they replaced were stale twice over before either construct left
 * runStage.mjs at all.)
 *
 * The mock is parameterized via a single vi.hoisted state object that each test sets
 * before invoking runReview and resets in its `finally` — the mock factory reads it at
 * call time, so one boundary mock covers both branches without per-test module re-mocking.
 */
import { describe, it, expect, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

// Narrowest possible boundary mock: node:fs/promises is passed through verbatim EXCEPT
// unlink of review_exhaustion_result.json, which throws `mockState.unlinkError` when set.
// vi.hoisted is required (rather than a bare module-scoped `let`) because vi.mock factories
// are hoisted above regular declarations — the factory closure must read a binding that
// survives that hoist, not a variable that only gets initialized after the mock registers.
const mockState = vi.hoisted(() => ({ unlinkError: null }))

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal()
  const unlink = async (path, ...rest) => {
    if (String(path).endsWith('review_exhaustion_result.json') && mockState.unlinkError) {
      throw mockState.unlinkError
    }
    return actual.unlink(path, ...rest)
  }
  return { ...actual, default: { ...actual.default, unlink }, unlink }
})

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

function testProgressMd() {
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
**Fixture:** QA-Fixture
**Depends on:** (none)

**Setup:**
1. [ ] Navigate to the fixture and set the metric data type to Date

**Checks:**
- [ ] \`chk-1\` metric-data-type = Date (fixture: QA-Fixture)
`
}

// Score 3 on every criterion — a qualitative FAIL, but the deterministic gate stays
// clean (test_progress.md matches MANIFEST exactly), which is required for the
// proceed_at_risk path to ever reach the unlink at all.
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

function makeReviewInProgressTask(runId) {
  const base = defaultTask(runId, '', 'https://example.com', 'testuser', { skip_confirm: false })
  return {
    ...base,
    status: 'in_progress',
    review_iteration: 3,
    flags: { ...base.flags, skip_confirm: false },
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

// Writes a complete v2 run dir at review_iteration 3 with a clean gate (exact-match
// test_progress.md) and a FAIL review, so decideReviewExhaustion is reachable at
// choice: 'proceed_at_risk' — the exact path that walks through the unlink under test.
// task.stages.review.status stays 'in_progress' (never 'completed'), so runReview does
// not short-circuit at the `status === 'completed'` guard before reaching the unlink.
function writeRunDir(runId) {
  const runDir = mkdtempSync(join(tmpdir(), 'reviewExhaustionCleanup-test-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })

  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(MANIFEST, null, 2))
  writeFileSync(join(runDir, 'test_progress.md'), testProgressMd())
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), SOURCE_PLAN_MD)
  writeFileSync(join(runDir, 'review_result.md'), FAIL_REVIEW_RESULT)
  writeFileSync(join(runDir, 'review_exhaustion_result.json'), JSON.stringify({ choice: 'proceed_at_risk', operator: 'harry' }))

  const task = makeReviewInProgressTask(runId)
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/test-st-run-dir' }))
  return runDir
}

describe('review result cleanup — unlink catch branch coverage (P1 #374 4.3)', () => {
  it('a non-ENOENT result-cleanup failure (EBUSY) propagates and rejects runReview', async () => {
    const { runReview } = await import('../lib/pipeline/runStage.mjs')
    const { loadState } = await import('../lib/run-context/workflowState.mjs')

    mockState.unlinkError = Object.assign(
      new Error("EBUSY: resource busy or locked, unlink 'review_exhaustion_result.json'"),
      { code: 'EBUSY' },
    )
    const runDir = writeRunDir('REVIEW-CLEANUP-EBUSY')
    try {
      const state = await loadState(runDir, { runId: 'REVIEW-CLEANUP-EBUSY', qaPlanPath: '', envs: null })

      await expect(runReview(state, { runDir })).rejects.toMatchObject({ code: 'EBUSY' })

      // Fail closed: the operator's answer file is still on disk and the stage did NOT
      // complete behind a cleanup failure it never reported.
      expect(existsSync(join(runDir, 'review_exhaustion_result.json'))).toBe(true)
      expect(existsSync(join(runDir, 'review_waiver.json'))).toBe(false)
    } finally {
      mockState.unlinkError = null
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('ENOENT is tolerated — runReview resolves and review_waiver.json is written', async () => {
    const { runReview } = await import('../lib/pipeline/runStage.mjs')
    const { loadState } = await import('../lib/run-context/workflowState.mjs')

    mockState.unlinkError = Object.assign(
      new Error("ENOENT: no such file or directory, unlink 'review_exhaustion_result.json'"),
      { code: 'ENOENT' },
    )
    const runDir = writeRunDir('REVIEW-CLEANUP-ENOENT')
    try {
      const state = await loadState(runDir, { runId: 'REVIEW-CLEANUP-ENOENT', qaPlanPath: '', envs: null })

      // This proves the resolve path AND that we actually reached the unlink under test:
      // task.stages.review.status was 'in_progress' going in (never 'completed'), so the
      // short-circuit at the top of review/reviewStage.mjs's runReview did not fire.
      const result = await runReview(state, { runDir })
      expect(result.task.stages.review.status).toBe('completed')

      const waiverPath = join(runDir, 'review_waiver.json')
      expect(existsSync(waiverPath)).toBe(true)
      const waiver = JSON.parse(readFileSync(waiverPath, 'utf8'))
      expect(waiver.operator).toBe('harry')
      expect(waiver.manifest_hash).toBe('manifest-hash-abc123')
      expect(Array.isArray(waiver.findings)).toBe(true)
      expect(waiver.findings.length).toBeGreaterThan(0)
    } finally {
      mockState.unlinkError = null
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
