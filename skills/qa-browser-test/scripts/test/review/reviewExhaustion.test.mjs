/**
 * Subprocess smoke tests for the v2 review loop's fail-closed + `review_exhausted`
 * behavior (Task 5, ADR 0024 decision 10 / plan D9). These exercise the REAL
 * runStage.mjs main-guard code path via spawnResilient, on a synthetic but exact-shaped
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
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask, loadState, saveState } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import { runProgressPlanningStage, computeRewriteRequestId } from '../../lib/pipeline/progressPlanningStage.mjs'
import { runReview } from '../../lib/review/reviewStage.mjs'
import { MAX_GATE_ROUNDS_PER_SHARD } from '../../lib/coverage-contract/gateRouter.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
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
  return spawnResilient(NODE, [RUNSTAGE_PATH, 'review', runDir], {
    env: { ...process.env, ...envOverrides },
    timeout: NODE_TIMEOUT_MS,
  })
}

describe('review loop — fail-closed on unparseable output', () => {
  it('unparseable review output at iteration 0 is treated as an ERROR (resets for rewrite), never a silent PASS', { timeout: 45000 }, () => {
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

  it('unparseable review output at iteration 3 routes to exhaustion, never a silent PASS', { timeout: 45000 }, () => {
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
  it('a non-interactive run (skip_confirm) at iteration 3 STOPS with a non-zero exit — no auto-proceed', { timeout: 45000 }, () => {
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
  it('a wrong_fixture gate violation blocks the run even when the operator already answered proceed_at_risk', { timeout: 45000 }, () => {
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
    const { decideReviewExhaustion } = await import('../../lib/review/reviewExhaustion.mjs')
    const decision = decideReviewExhaustion({ skipConfirm: false, gateOk: false, choice: 'proceed_at_risk' })
    expect(decision.action).toBe('stop')
  })
})

describe('review loop — proceed-at-risk records an audited waiver', () => {
  it('a clean gate + operator proceed_at_risk completes the stage and persists manifest_hash + review_hash', { timeout: 45000 }, () => {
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

  it('operator choosing "retry_batch" resets for another 3-round batch instead of stopping or proceeding', { timeout: 45000 }, () => {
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

  it('operator choosing "stop" stops with a non-zero exit and no waiver', { timeout: 45000 }, () => {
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
// unlink failure, not just the benign "already gone" ENOENT. Only ENOENT may be
// tolerated; anything else must propagate.
//
// Coverage for BOTH branches of that catch (non-ENOENT propagates; ENOENT is tolerated
// and the waiver path still completes) lives in reviewExhaustionCleanup.test.mjs, run
// in-process against the real exported runReview with a boundary mock on node:fs/promises
// unlink — it was split out of this file (rather than sharing this file's subprocess-only
// tests) so the mock only exists where it is actually exercised. A prior subprocess-based
// "still tolerates ENOENT" test used to live here, but it never reached the unlink at all:
// a second runReviewStage() call short-circuits at review/reviewStage.mjs's
// `if (task.stages.review.status === 'completed') return state` guard before the cleanup
// code runs, so it passed regardless of whether ENOENT was actually tolerated.

describe('review loop — v1 runs are unaffected (no manifest -> gate is a no-op)', () => {
  it('a v1 run (no coverage_execution_manifest.json) skips the gate entirely', { timeout: 45000 }, () => {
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

// ── Task 15 (Increment 3, "Route structural gate failures by ownership") ────
//
// In-process (not subprocess): runReview is exported specifically "for in-process
// regression coverage of the review loop's failure paths (reviewExhaustion.test.mjs)"
// (its own doc comment in review/reviewStage.mjs). Building a genuinely CANONICAL/SHARDED
// test_progress/ tree that also trips coverageValidator.validateProjection requires
// driving the REAL wave machine (progressPlanningStage.runProgressPlanningStage) —
// a hand-written test_progress.md monolith (the style the rest of this file uses)
// cannot exercise this path, since progress.format must be 'sharded' for
// routeShardedGateViolation to fire at all.
//
// A note on why these fixtures are hand-shaped rather than "the obvious" violation:
// for a store that ALREADY passed progressStore.mjs's validateCanonicalProgress,
// every manifest-owned field (title/depth/fixture/dependencies/check identity+text)
// of EVERY unit already matches the manifest's own rendering exactly — validateProjection's
// missing_check/wrong_fixture/bad_dependency/missing_unit checks are therefore
// structurally unreachable at this point (a genuine mismatch there would already
// have thrown a PROGRESS_UNIT_PARITY_VIOLATION earlier in the SAME read). What
// remains reachable, because progressStore.mjs validates each unit against its OWN
// manifest-owned scaffold independently and never cross-checks siblings, is a
// check_id the manifest itself declares twice for the SAME unit (a manifest-freeze
// bug, not a planner prose bug) — caught only by validateProjection's whole-document
// duplicate-check pass. See coverageValidator.test.mjs's matching unit test.

const U1 = 'scenario-01--Library-Report--authoring'
const LOAD_OPTS = { runId: 'GATE-ROUTE', qaPlanPath: '', envs: null, flags: {} }
const SETUP_STEP_LINE_RE = /(\*\*Setup:\*\*\n)1\. \[ \] .*/
const ENV_INFO = { project: 'GATE-ROUTE', envs: { library: { urls: { default: 'https://env/MicroStrategyLibrary' }, users: { admin: 'ai-admin-1' } } } }

// A source plan with NO empty oracle — matches SOURCE_PLAN_MD's shape (already
// proven compatible with validateOracles by the wrong_fixture test above), reused
// as the default so only the source-blocker test needs a different plan text.
const NON_EMPTY_ORACLE_PLAN_MD = SOURCE_PLAN_MD

// Deliberately a bare action step with NO nested "expected" leaf beneath it —
// parseQaPlan.mjs's parseSteps yields `{ action, expected: '' }` for exactly this
// shape (a level-3 step line with no deeper child).
const EMPTY_ORACLE_PLAN_MD = `QA Plan

- Metric
    - Data type
        - Metric data type formatting <P1>
            - Change the metric data type to Date
`

function manifestWithDuplicateCheck() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric data type formatting', priority: 'P1' }],
    execution_units: [
      { id: U1, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    ],
    // Task 3's manifest builder would never freeze this — hand-constructed here
    // (like progressPlanningStage.test.mjs's own fixtures) to isolate ONE
    // reachable defect: the SAME check_id declared twice for the SAME unit.
    checks: [
      { check_id: 'chk-1', unit_id: U1, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture' },
      { check_id: 'chk-1', unit_id: U1, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture' },
    ],
    dependencies: [],
    expected_counts: { browser_units: 1, checks: 2 },
  }
}

function manifestSingleUnit(overrides = {}) {
  return {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Metric data type formatting', priority: 'P1' }],
    execution_units: [
      { id: U1, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'chk-1', unit_id: U1, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-Fixture' },
    ],
    dependencies: [],
    expected_counts: { browser_units: 1, checks: 1 },
    ...overrides,
  }
}

function seedCanonicalRunDir(manifest, { qaPlanMd = NON_EMPTY_ORACLE_PLAN_MD } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'gate-routing-test-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), qaPlanMd)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_INFO))
  return runDir
}

// Drives the REAL wave machine to completion: dispatch -> fill the ONE Setup
// placeholder each round -> resume, until runProgressPlanningStage completes the
// test_plan stage (proving validateCanonicalProgress accepts the resulting store).
// Persists the completion to disk itself — runProgressPlanningStage's completion
// branch (mirroring every other stage handler) returns the completed state without
// saving it; only stageHandlerRun.mjs's runStageHandler (`await saveState(await
// handler(state, stageOpts))`) does that in production, so a caller driving the stage
// in-process must do the same before relying on task.json reflecting completion.
async function completeTestPlanWave(runDir) {
  for (let i = 0; i < 5; i += 1) {
    const state = await loadState(runDir, LOAD_OPTS)
    try {
      const result = await runProgressPlanningStage(state, { runDir })
      await saveState(result)
      return result
    } catch (err) {
      if (err?.type !== 'SpawnSignal') throw err
      const manifest = JSON.parse(readFileSync(err.manifestPath, 'utf8'))
      for (const req of manifest.requests) {
        const text = readFileSync(req.dispatch.args.output_file, 'utf8')
        const filled = extractUnitBlocks(text)
          .map((b) => b.text.replace(SETUP_STEP_LINE_RE, '$11. [ ] Fill it in'))
          .join('\n')
        writeFileSync(req.dispatch.args.output_file, filled)
      }
    }
  }
  throw new Error(`test_plan wave for ${runDir} did not complete within 5 iterations`)
}

describe('review loop — v2 canonical/sharded gate violations route by ownership (Task 15)', () => {
  it('a shard-scoped defect (duplicate_check) routes as a SCOPED rewrite request with planner attempt accounting — never a whole-stage reset, and closes the wave machine\'s reset<->no-op loop', async () => {
    const runDir = seedCanonicalRunDir(manifestWithDuplicateCheck())
    try {
      const completed = await completeTestPlanWave(runDir)
      expect(completed.task.stages.test_plan.status).toBe('completed')

      // Regression proof FIRST: an EMPTY rewriteRequests array — exactly what the
      // OLD handleGateViolation's whole-document reset left behind for a sharded
      // run (it never recorded any rewriteRequests at all) — completes the wave
      // machine IMMEDIATELY, with NO dispatch, even though the canonical text
      // below still carries the duplicate-check defect. This is the reset<->no-op
      // loop Task 15 closes.
      const noOpProbe = await loadState(runDir, LOAD_OPTS)
      const noOpResult = await runProgressPlanningStage(noOpProbe, { runDir }, { rewriteRequests: [] })
      expect(noOpResult.task.stages.test_plan.status).toBe('completed')
      expect((await readEvents(runDir)).filter((e) => e.kind === 'planner_rewrite_dispatched')).toHaveLength(0)

      // Now exercise the REAL gate through runReview.
      const preReview = await loadState(runDir, LOAD_OPTS)
      const reviewResult = await runReview(preReview, { runDir })

      // Routed for a scoped retry — never STOPped, never left completed.
      expect(reviewResult.task.stages.test_plan.status).toBe('pending')
      expect(reviewResult.task.stages.review.status).toBe('pending')
      expect(existsSync(join(runDir, 'gate_block.json'))).toBe(false)

      const rewriteEvents = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
      expect(rewriteEvents).toHaveLength(1)
      expect(rewriteEvents[0].shard_id).toBe('library-01')
      // SCOPED to the one affected unit — never the shard's whole membership, and
      // never "every shard" (there is only one shard here, but a multi-shard
      // fixture is covered directly by gateRouter.test.mjs's pure unit tests).
      expect(rewriteEvents[0].allowed_unit_ids).toEqual([U1])
      expect(rewriteEvents[0].feedback).toContain('projection_parity')
      expect(rewriteEvents[0].feedback).toContain('non-waivable')
      // Origin-tagged 'gate' (Task 15 post-review fix, Important 2) — never
      // 'review', so shardedReviewStage.mjs's OWN review-round counter never
      // sees this event.
      expect(rewriteEvents[0].requested_by).toBe('gate')

      // Reconstruct rewriteRequests exactly the way testPlanRewriteRequests.mjs's
      // loadPendingRewriteRequests does, and drive the wave machine with them —
      // proves the recorded request actually DISPATCHES a scoped fix (not a no-op)
      // and that the planner's own per-requestId attempt budget is engaged.
      const rewriteRequests = rewriteEvents.map((e) => ({
        requestId: e.request_id, shardId: e.shard_id, allowedUnitIds: e.allowed_unit_ids,
        feedback: e.feedback, reviewRound: e.review_round, baseShardSha256: e.base_shard_sha256,
        requestedBy: e.requested_by,
      }))
      const dispatchState = await loadState(runDir, LOAD_OPTS)
      let spawnErr = null
      try {
        await runProgressPlanningStage(dispatchState, { runDir }, { rewriteRequests })
      } catch (err) {
        spawnErr = err
      }
      expect(spawnErr?.type).toBe('SpawnSignal')
      const dispatchManifest = JSON.parse(readFileSync(spawnErr.manifestPath, 'utf8'))
      expect(dispatchManifest.requests).toHaveLength(1)
      expect(dispatchManifest.requests[0].shard_id).toBe('library-01')
      expect(dispatchManifest.requests[0].rewrite_request_id).toBe(rewriteRequests[0].requestId)
      expect(dispatchManifest.requests[0].rewrite_request_id).toBe(computeRewriteRequestId({
        shardId: 'library-01', allowedUnitIds: [U1], feedback: rewriteRequests[0].feedback,
        reviewRound: rewriteRequests[0].reviewRound, baseShardSha256: rewriteRequests[0].baseShardSha256,
      }))

      const plannerAttempts = (await readEvents(runDir))
        .filter((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === rewriteRequests[0].requestId)
      expect(plannerAttempts).toHaveLength(1)
      expect(plannerAttempts[0].attempt).toBe(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Critical 1 (post-review fix): the digest-drift loop that survives the FIRST
  // fix above. Drives ONE full gate round to completion: runReview routes the
  // defect, the planner's rewrite request is dispatched, the planner edits Setup
  // (the only field it may touch — Checks is manifest-owned/immutable, so the
  // duplicate_check defect survives every promotion), and the edit is promoted
  // (digest changes). Returns `{ stopped: true, error }` if runReview instead
  // threw a gate_blocked STOP.
  async function driveOneGateRoundOrStop(runDir, roundLabel) {
    const preReview = await loadState(runDir, LOAD_OPTS)
    let reviewResult
    try {
      reviewResult = await runReview(preReview, { runDir })
    } catch (err) {
      return { stopped: true, error: err }
    }
    expect(reviewResult.task.stages.test_plan.status).toBe('pending')

    const events = await readEvents(runDir)
    const active = events.filter((e) => e.kind === 'review_rewrite_requested' && e.requested_by === 'gate')
    const latest = active[active.length - 1]
    const rewriteRequests = [{
      requestId: latest.request_id, shardId: latest.shard_id, allowedUnitIds: latest.allowed_unit_ids,
      feedback: latest.feedback, reviewRound: latest.review_round, baseShardSha256: latest.base_shard_sha256,
      requestedBy: latest.requested_by,
    }]

    const dispatchState = await loadState(runDir, LOAD_OPTS)
    let spawnErr = null
    try {
      await runProgressPlanningStage(dispatchState, { runDir }, { rewriteRequests })
    } catch (err) {
      spawnErr = err
    }
    expect(spawnErr?.type).toBe('SpawnSignal')
    const dispatchManifest = JSON.parse(readFileSync(spawnErr.manifestPath, 'utf8'))
    const req = dispatchManifest.requests[0]
    const text = readFileSync(req.dispatch.args.output_file, 'utf8')
    const updated = extractUnitBlocks(text)
      .map((b) => b.text.replace(SETUP_STEP_LINE_RE, `$11. [ ] Fix attempt ${roundLabel}`))
      .join('\n')
    writeFileSync(req.dispatch.args.output_file, updated)

    const promoteState = await loadState(runDir, LOAD_OPTS)
    const promoted = await runProgressPlanningStage(promoteState, { runDir }, { rewriteRequests })
    await saveState(promoted)
    return { stopped: false }
  }

  it('after MAX_GATE_ROUNDS_PER_SHARD gate-originated rounds for a planner-unfixable shard defect, the NEXT gate check STOPs with a typed gate_block error instead of dispatching another round — closing the digest-drift loop (Critical 1)', async () => {
    const runDir = seedCanonicalRunDir(manifestWithDuplicateCheck())
    try {
      await completeTestPlanWave(runDir)

      // Rounds 1..MAX_GATE_ROUNDS_PER_SHARD: each promotes (Setup changes; Checks
      // — manifest-owned, immutable to the planner — cannot be fixed, so the
      // duplicate_check defect survives every promotion) and is routed for
      // another scoped retry, never STOPping.
      for (let round = 1; round <= MAX_GATE_ROUNDS_PER_SHARD; round += 1) {
        const outcome = await driveOneGateRoundOrStop(runDir, round)
        expect(outcome.stopped).toBe(false)
      }

      const gateEventsSoFar = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested' && e.requested_by === 'gate')
      expect(gateEventsSoFar).toHaveLength(MAX_GATE_ROUNDS_PER_SHARD)
      expect(gateEventsSoFar.map((e) => e.review_round)).toEqual([1, 2, 3])

      // The NEXT gate check: the shard's gate-round budget is exhausted — STOP,
      // never a 4th dispatch.
      const preReview = await loadState(runDir, LOAD_OPTS)
      await expect(runReview(preReview, { runDir })).rejects.toThrow(/gate_blocked/)

      const gateEventsAfter = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested' && e.requested_by === 'gate')
      expect(gateEventsAfter).toHaveLength(MAX_GATE_ROUNDS_PER_SHARD) // no 4th event minted

      const postTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(postTask.stages.test_plan.status).toBe('completed') // never reset for a doomed retry

      const block = JSON.parse(readFileSync(join(runDir, 'gate_block.json'), 'utf8'))
      expect(block.classification).toBe('gate_round_exhausted')
      expect(block.sourceBlockers).toEqual([])
      expect(block.internalDefects).toEqual([])
      expect(block.exhaustedShardRounds).toHaveLength(1)
      expect(block.exhaustedShardRounds[0].shardId).toBe('library-01')
      expect(block.exhaustedShardRounds[0].gateRounds).toBe(MAX_GATE_ROUNDS_PER_SHARD)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('an unresolved_oracle gate violation (source blocker) STOPs with a typed error — never routed to any shard, never retried', async () => {
    const runDir = seedCanonicalRunDir(manifestSingleUnit(), { qaPlanMd: EMPTY_ORACLE_PLAN_MD })
    try {
      const completed = await completeTestPlanWave(runDir)
      expect(completed.task.stages.test_plan.status).toBe('completed')

      const preReview = await loadState(runDir, LOAD_OPTS)
      await expect(runReview(preReview, { runDir })).rejects.toThrow(/gate_blocked/)

      // Never reset for a doomed retry — test_plan stays exactly as it was.
      const postTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(postTask.stages.test_plan.status).toBe('completed')

      expect((await readEvents(runDir)).some((e) => e.kind === 'review_rewrite_requested')).toBe(false)

      const block = JSON.parse(readFileSync(join(runDir, 'gate_block.json'), 'utf8'))
      expect(block.classification).toBe('source_blocker')
      expect(block.sourceBlockers).toContainEqual({ kind: 'unresolved_oracle', detail: { source_scenario_id: 'scenario-01' } })
      expect(block.internalDefects).toEqual([])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a count_mismatch gate violation (internal defect — no unit to blame) STOPs with a typed error — never routed to any shard, never retried', async () => {
    const runDir = seedCanonicalRunDir(manifestSingleUnit({ expected_counts: { browser_units: 1, checks: 99 } }))
    try {
      const completed = await completeTestPlanWave(runDir)
      expect(completed.task.stages.test_plan.status).toBe('completed')

      const preReview = await loadState(runDir, LOAD_OPTS)
      await expect(runReview(preReview, { runDir })).rejects.toThrow(/gate_blocked/)

      const postTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(postTask.stages.test_plan.status).toBe('completed')

      expect((await readEvents(runDir)).some((e) => e.kind === 'review_rewrite_requested')).toBe(false)

      const block = JSON.parse(readFileSync(join(runDir, 'gate_block.json'), 'utf8'))
      expect(block.classification).toBe('internal_defect')
      expect(block.internalDefects).toContainEqual({ kind: 'count_mismatch', detail: { of: 'checks', expected: 99, actual: 1 } })
      expect(block.sourceBlockers).toEqual([])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
