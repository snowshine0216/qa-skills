// Task 16 (Increment 3 — "Bind whole-plan user approval to an immutable
// snapshot") Step 1/2 — failing tests for runProgressApprovalStage.
//
// Drives the REAL canonical progress store + sharded review stage (exactly as
// a real coverage-contract v2 run would produce them) against a real temp run
// dir — not mocks — because the point of this stage is the disk-derived
// digest-binding/precondition/feedback-routing state machine. Reuses the same
// fixture shape shardedReviewStage.test.mjs / progressPlanningStage.test.mjs
// already validated (manifest(), PLAN_MD, 3 shards for 5 units).

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { loadState, finishStageWithEvent, saveState, defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import { runProgressPlanningStage } from '../../lib/pipeline/progressPlanningStage.mjs'
import { checkoutProgressShard, promoteProgressShard } from '../../lib/progress-tracking/progressStore.mjs'
import { runShardedReviewStage, reviewResultSummaryFile } from '../../lib/review/shardedReviewStage.mjs'
import { rewriteRequestFromEvent } from '../../lib/unit-commit/rewriteRequestEvents.mjs'
import { localApplicableRubrics, headerApplicableRubrics } from '../../lib/review/reviewRubrics.mjs'
import {
  runProgressApprovalStage, computeFeedbackScopeRequestId, classifyFeedbackScopeResult,
  USER_FEEDBACK_SCOPE_STALE, USER_FEEDBACK_HEADER_SOURCE_REQUIRED, unlinkIfExists,
} from '../../lib/pipeline/progressApprovalStage.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_MD = readFileSync(join(HERE, '..', 'fixtures', 'coverage-contract-v2', 'inline_qa_plan.md'), 'utf8')

const U_LIB_1 = 'scenario-001--Library-Dashboard--view'
const U_BIWEB = 'scenario-001--BIWeb-Document--view'
const U_LIB_2 = 'scenario-002--Library-Dashboard--edit'
const U_WS = 'scenario-002--Webstation-Editor--view'
const U_LIB_3 = 'scenario-003--Library-Dashboard--view'

function manifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [
      { id: 'scenario-001', title: 'Login flow', priority: 'P1' },
      { id: 'scenario-002', title: 'Grid sort', priority: 'P2' },
      { id: 'scenario-003', title: 'Export to Excel', priority: 'P2' },
    ],
    execution_units: [
      { id: U_LIB_1, source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: U_BIWEB, source_scenario_id: 'scenario-001', surface: 'BIWeb-Document', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: U_LIB_2, source_scenario_id: 'scenario-002', surface: 'Library-Dashboard', mode: 'edit', kind: 'browser', coverage_depth: 'master' },
      { id: U_WS, source_scenario_id: 'scenario-002', surface: 'Webstation-Editor', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: U_LIB_3, source_scenario_id: 'scenario-003', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'chk-001a', unit_id: U_LIB_1, dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
      { check_id: 'chk-002a', unit_id: U_BIWEB, dimension: 'title', value: 'Login flow', fixture_name: 'QA-Doc' },
      { check_id: 'chk-003a', unit_id: U_LIB_2, dimension: 'edit', value: 'saves', fixture_name: 'QA-Dash' },
      { check_id: 'chk-004a', unit_id: U_WS, dimension: 'editor', value: 'opens', fixture_name: 'QA-Dash' },
      { check_id: 'chk-005a', unit_id: U_LIB_3, dimension: 'export', value: 'xlsx', fixture_name: 'QA-Dash' },
    ],
    dependencies: [{ from: U_LIB_1, to: U_LIB_2, type: 'fixture' }],
  }
}

const ENV_INFO = {
  project: 'BCIN-8194',
  envs: {
    library: { urls: { default: 'https://env/MicroStrategyLibrary' }, users: { admin: 'ai-admin-1' } },
    webstation: { urls: {}, users: {} },
    bi_web: { urls: {}, users: {} },
  },
}

const OBJECTS = {
  standalone_files: [],
  strategy_objects: [{ name: 'QA-Dash', object_type: 'dashboard', when_to_use: 'shared fixture' }],
}

const STRATEGY_TEST_RUN_DIR = '/tmp/test-st-run-dir'

const dirs = []
function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'progress-approval-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true })
})

function seedRunJson(runDir) {
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'CC-APPROVAL', strategy_test_run_dir: STRATEGY_TEST_RUN_DIR, started_at: new Date().toISOString() }))
}

function seedRun() {
  const runDir = makeRunDir()
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_INFO))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS))
  seedRunJson(runDir)
  return runDir
}

async function loadFreshState(runDir) {
  return loadState(runDir, { runId: 'CC-APPROVAL', qaPlanPath: '', envs: null, flags: {} })
}

async function runPlanningWave(runDir, rewriteRequests) {
  const state = await loadFreshState(runDir)
  try {
    const result = await runProgressPlanningStage(state, { runDir }, rewriteRequests ? { rewriteRequests } : undefined)
    return { completed: true, state: result }
  } catch (err) {
    if (err?.type === 'SpawnSignal') {
      const manifestJson = JSON.parse(readFileSync(err.manifestPath, 'utf8'))
      return { completed: false, manifestPath: err.manifestPath, manifest: manifestJson }
    }
    throw err
  }
}

function findPlanningRequestForShard(wave, shardId) {
  return wave.manifest.requests.find((r) => r.shard_id === shardId)
}

async function completeBasePlanningWave(runDir) {
  const wave1 = await runPlanningWave(runDir)
  for (const shardId of ['library-01', 'biweb-01', 'webstation-01']) {
    const req = findPlanningRequestForShard(wave1, shardId)
    const text = readFileSync(req.dispatch.args.output_file, 'utf8')
    const blocks = extractUnitBlocks(text)
    const updated = blocks.map((b) => b.text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/, `$1${1}. [ ] Fill ${b.id}`)).join('\n')
    writeFileSync(req.dispatch.args.output_file, updated)
  }
  const wave2 = await runPlanningWave(runDir)
  expect(wave2.completed).toBe(true)
}

async function reviewOnce(runDir) {
  const state = await loadFreshState(runDir)
  try {
    const result = await runShardedReviewStage(state, { runDir })
    return { spawned: false, result }
  } catch (err) {
    if (err?.type === 'SpawnSignal') {
      const manifestJson = JSON.parse(readFileSync(err.manifestPath, 'utf8'))
      return { spawned: true, manifestPath: err.manifestPath, manifest: manifestJson }
    }
    throw err
  }
}

function findReviewRequest(wave, targetId) {
  return wave.manifest.requests.find((r) => r.target_id === targetId)
}

function stageResult(wave, targetId, result) {
  const req = findReviewRequest(wave, targetId)
  writeFileSync(req.dispatch.args.output_file, JSON.stringify(result))
}

function extractExpectedHashesFromPrompt(prompt) {
  const match = prompt.match(/"input_hashes":\s*(\{[\s\S]*?\n\s*\})/)
  return JSON.parse(match[1])
}

function buildPassingLocalResult(shardId, prompt) {
  const scores = Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 10]))
  return { target: { kind: 'shard', shard_id: shardId }, input_hashes: extractExpectedHashesFromPrompt(prompt), scores, findings: [], verdict: 'PASS' }
}

function buildPassingHeaderResult(prompt) {
  const scores = Object.fromEntries(headerApplicableRubrics().map((r) => [r.id, 10]))
  return { target: { kind: 'header' }, input_hashes: extractExpectedHashesFromPrompt(prompt), scores, findings: [], verdict: 'PASS' }
}

async function stageAllPassing(wave) {
  for (const shardId of ['library-01', 'biweb-01', 'webstation-01']) {
    const req = findReviewRequest(wave, shardId)
    stageResult(wave, shardId, buildPassingLocalResult(shardId, req.dispatch.args.task))
  }
  const headerReq = findReviewRequest(wave, 'header')
  stageResult(wave, 'header', buildPassingHeaderResult(headerReq.dispatch.args.task))
}

// Persist test_plan/review as 'completed' on disk — mirrors what review/reviewStage.mjs's
// and test-plan/testPlanV2Dispatch.mjs's dispatchShardedReview/runProgressPlanningStage
// CALLERS do in production
// (runProgressPlanningStage/runShardedReviewStage themselves never call saveState
// on their own completion path — only the caller commits it).
async function persistStagesCompleted(runDir, stageKeys) {
  let state = await loadFreshState(runDir)
  for (const key of stageKeys) {
    const { task, run } = await finishStageWithEvent(state.task, state.run, key, { runDir })
    state = { ...state, task, run }
  }
  await saveState(state)
}

async function seedApprovedReadyRun() {
  const runDir = seedRun()
  await completeBasePlanningWave(runDir)
  const wave = await reviewOnce(runDir)
  await stageAllPassing(wave)
  const passed = await reviewOnce(runDir)
  expect(passed.result.status).toBe('passed')
  await persistStagesCompleted(runDir, ['test_plan', 'review'])
  return runDir
}

async function runApproval(runDir) {
  const state = await loadFreshState(runDir)
  try {
    const result = await runProgressApprovalStage(state, { runDir })
    return { completed: true, state: result }
  } catch (err) {
    if (err?.type === 'SpawnSignal') {
      const manifestJson = JSON.parse(readFileSync(err.manifestPath, 'utf8'))
      return { completed: false, manifestPath: err.manifestPath, manifest: manifestJson }
    }
    throw err
  }
}

const APPROVAL_RESULT_PATH = (runDir) => join(runDir, 'user_approval_result.json')
const SCOPE_MANIFEST_PATH = (runDir) => join(runDir, 'spawn_manifest_user_feedback_scope.json')
const SCOPE_RESULT_PATH = (runDir) => join(runDir, 'user_feedback_scope_result.json')

// A stale approved:true result is moved OUT of the consumable path (never
// re-read as a pending result on a later blind resume) — find wherever it
// landed, since the digest suffix in its name is not known ahead of time.
function findStaleApprovalResultFile(runDir) {
  const names = readdirSync(runDir).filter((n) => /^user_approval_result\.stale\.[0-9a-f]{12}\.json$/.test(n))
  return names.length > 0 ? join(runDir, names[0]) : null
}

// ── Step 1: binding invariants ──────────────────────────────────────────────

describe('runProgressApprovalStage — v2 snapshot binding', () => {
  it('throws when test_plan/review are not both completed yet (gate + shard reviews + header review must pass first)', async () => {
    const runDir = seedRun()
    await completeBasePlanningWave(runDir) // produces a real canonical progress tree
    // review has NOT been driven to passed, and completion was never persisted —
    // task.stages.test_plan/review are still 'pending' on disk.
    await expect(runApproval(runDir)).rejects.toThrow(/test_plan and review/)
  })

  it('first entry dispatches spawn_manifest_user_approval.json pointing at ONE immutable assembled snapshot', async () => {
    const runDir = await seedApprovedReadyRun()
    const first = await runApproval(runDir)
    expect(first.completed).toBe(false)
    expect(first.manifest.type).toBe('user_plan_approval')
    expect(first.manifest.snapshot_path).toMatch(/derived[\\/]test_progress\.[0-9a-f]{64}\.md$/)
    expect(first.manifest.snapshot_sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(existsSync(first.manifest.snapshot_path)).toBe(true)
    expect(first.manifest.iteration).toBe(0)

    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.user_plan_approval.status).toBe('in_progress')
  })

  it('approved:true completes the stage and binds the approval audit to the approved digest', async () => {
    const runDir = await seedApprovedReadyRun()
    const first = await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true }))

    const second = await runApproval(runDir)
    expect(second.completed).toBe(true)
    expect(second.state.task.stages.user_plan_approval.status).toBe('completed')
    expect(second.state.task.user_plan_approved_snapshot_sha256).toBe(first.manifest.snapshot_sha256)
    expect(existsSync(APPROVAL_RESULT_PATH(runDir))).toBe(false)
  })

  it('feedback with affected_unit_ids invalidates approval — resets test_plan+review, bumps iteration, dispatches user_plan_revision', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({
      approved: false, feedback: 'library-02 setup needs a real selector', affected_unit_ids: [U_LIB_2],
    }))

    const second = await runApproval(runDir)
    expect(second.completed).toBe(false)
    expect(second.manifest.type).toBe('user_plan_revision')
    expect(second.manifest.iteration).toBe(1)

    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.test_plan.status).toBe('pending')
    expect(savedState.task.stages.review.status).toBe('pending')
    expect(savedState.task.stages.user_plan_approval.status).toBe('in_progress')
    expect(savedState.task.user_plan_approval_iteration).toBe(1)
  })

  it('a shard change (planner rewrite + fresh review pass) produces a SECOND approval manifest at a NEW snapshot path', async () => {
    const runDir = await seedApprovedReadyRun()
    const first = await runApproval(runDir)

    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({
      approved: false, feedback: 'add a selector', affected_unit_ids: [U_LIB_2],
    }))
    await runApproval(runDir)

    const rewriteEvent = (await readEvents(runDir)).find((e) => e.kind === 'review_rewrite_requested' && e.shard_id === 'library-01')
    expect(rewriteEvent).toBeTruthy()
    const rr = rewriteRequestFromEvent(rewriteEvent)

    // Drive the rewrite wave to completion (real checkout/promote cycle).
    const wave1 = await runPlanningWave(runDir, [rr])
    expect(wave1.completed).toBe(false)
    const req = findPlanningRequestForShard(wave1, 'library-01')
    const text = readFileSync(req.dispatch.args.output_file, 'utf8')
    const blocks = extractUnitBlocks(text)
    const updated = blocks.map((b) => (b.id === U_LIB_2 ? b.text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/, '$1' + '1. [ ] Use selector #foo') : b.text)).join('\n')
    writeFileSync(req.dispatch.args.output_file, updated)
    const wave2 = await runPlanningWave(runDir, [rr])
    expect(wave2.completed).toBe(true)
    await persistStagesCompleted(runDir, ['test_plan'])

    // Re-review: only library-01's digest changed.
    const rwave = await reviewOnce(runDir)
    expect(rwave.spawned).toBe(true)
    expect(rwave.manifest.requests.map((r) => r.target_id)).toEqual(['library-01'])
    stageResult(rwave, 'library-01', buildPassingLocalResult('library-01', findReviewRequest(rwave, 'library-01').dispatch.args.task))
    const rresult = await reviewOnce(runDir)
    expect(rresult.result.status).toBe('passed')
    await persistStagesCompleted(runDir, ['review'])

    const third = await runApproval(runDir)
    expect(third.completed).toBe(false)
    expect(third.manifest.type).toBe('user_plan_approval')
    expect(third.manifest.snapshot_sha256).not.toBe(first.manifest.snapshot_sha256)
    expect(third.manifest.snapshot_path).not.toBe(first.manifest.snapshot_path)
    expect(existsSync(third.manifest.snapshot_path)).toBe(true)
  })
})

// ── Post-review fix: CRITICAL 1 — stale approval result must never be
// audit-bound to a digest the approver did not see ──────────────────────────

describe('runProgressApprovalStage — stale approved:true results are rejected, never audit-bound (Critical 1)', () => {
  it('D1/D2 repro: feedback resets at D1, a late lane writes approved:true against D1, the replan completes at D2 — the stale result is preserved, rejected, and a fresh manifest is reissued at D2; nothing is ever audit-bound to D1', async () => {
    const runDir = await seedApprovedReadyRun()
    const first = await runApproval(runDir)
    const d1 = first.manifest.snapshot_sha256

    // Feedback at D1 → stages reset (routes U_LIB_2 to library-01).
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({
      approved: false, feedback: 'add a selector', affected_unit_ids: [U_LIB_2],
    }))
    await runApproval(runDir)

    // A late lane writes approved:true — still implicitly answering the
    // ORIGINAL D1 dispatch (no snapshot_sha256 field, matching the
    // documented v1-compatible result shape). Nobody consumes it yet.
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true }))

    // Meanwhile the replan completes for real — D2.
    const rewriteEvent = (await readEvents(runDir)).find((e) => e.kind === 'review_rewrite_requested' && e.shard_id === 'library-01')
    const rr = rewriteRequestFromEvent(rewriteEvent)
    const wave1 = await runPlanningWave(runDir, [rr])
    const req = findPlanningRequestForShard(wave1, 'library-01')
    const text = readFileSync(req.dispatch.args.output_file, 'utf8')
    const blocks = extractUnitBlocks(text)
    const updated = blocks.map((b) => (b.id === U_LIB_2 ? b.text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/, '$1' + '1. [ ] Use selector #foo') : b.text)).join('\n')
    writeFileSync(req.dispatch.args.output_file, updated)
    const wave2 = await runPlanningWave(runDir, [rr])
    expect(wave2.completed).toBe(true)
    await persistStagesCompleted(runDir, ['test_plan'])

    const rwave = await reviewOnce(runDir)
    stageResult(rwave, 'library-01', buildPassingLocalResult('library-01', findReviewRequest(rwave, 'library-01').dispatch.args.task))
    const rresult = await reviewOnce(runDir)
    expect(rresult.result.status).toBe('passed')
    await persistStagesCompleted(runDir, ['review'])

    // The stale approved:true result is STILL sitting there, unconsumed.
    expect(existsSync(APPROVAL_RESULT_PATH(runDir))).toBe(true)

    const third = await runApproval(runDir)
    const d2 = third.manifest.snapshot_sha256

    // Never completed — no fabricated audit trail.
    expect(third.completed).toBe(false)
    expect(third.manifest.type).toBe('user_plan_approval')
    expect(d2).not.toBe(d1)

    // Moved OUT of the consumable path — never sitting at
    // user_approval_result.json again (that would silently "re-arm" on a
    // later blind resume once a future manifest happens to match it).
    expect(existsSync(APPROVAL_RESULT_PATH(runDir))).toBe(false)
    const stalePath = findStaleApprovalResultFile(runDir)
    expect(stalePath).toBeTruthy()
    // Preserved with its ORIGINAL bytes — untouched, just relocated.
    expect(JSON.parse(readFileSync(stalePath, 'utf8'))).toEqual({ approved: true })

    const staleEvents = (await readEvents(runDir)).filter((e) => e.kind === 'user_approval_result_stale')
    expect(staleEvents).toHaveLength(1)

    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.user_plan_approval.status).toBe('in_progress')
    expect(savedState.task.user_plan_approved_snapshot_sha256).toBeUndefined()

    // A BLIND resume (no new files written by anyone) must NOT launder the
    // stale approval through just because the reissued manifest now happens
    // to carry D2 too — the stale result is gone from the consumable path,
    // so there is nothing left to (mis)match against.
    const fourth = await runApproval(runDir)
    expect(fourth.completed).toBe(false)
    expect(fourth.manifest.type).toBe('user_plan_approval')
    expect(fourth.manifest.snapshot_sha256).toBe(d2)
    expect(existsSync(APPROVAL_RESULT_PATH(runDir))).toBe(false)
    // The renamed stale file is untouched — still exactly one, same bytes.
    expect(readdirSync(runDir).filter((n) => /^user_approval_result\.stale\./.test(n))).toHaveLength(1)
    const stillNoApproval = await loadFreshState(runDir)
    expect(stillNoApproval.task.stages.user_plan_approval.status).toBe('in_progress')
    expect(stillNoApproval.task.user_plan_approved_snapshot_sha256).toBeUndefined()

    // A FRESH approved:true at the current (D2) digest then completes normally.
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true }))
    const fifth = await runApproval(runDir)
    expect(fifth.completed).toBe(true)
    expect(fifth.state.task.stages.user_plan_approval.status).toBe('completed')
    expect(fifth.state.task.user_plan_approved_snapshot_sha256).toBe(d2)
    expect(existsSync(APPROVAL_RESULT_PATH(runDir))).toBe(false)
  })

  it('a matching digest still completes normally (happy path unchanged)', async () => {
    const runDir = await seedApprovedReadyRun()
    const first = await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true }))

    const second = await runApproval(runDir)
    expect(second.completed).toBe(true)
    expect(second.state.task.stages.user_plan_approval.status).toBe('completed')
    expect(second.state.task.user_plan_approved_snapshot_sha256).toBe(first.manifest.snapshot_sha256)
    expect(existsSync(APPROVAL_RESULT_PATH(runDir))).toBe(false)
  })

  it('honors an OPTIONAL snapshot_sha256 field on the result — a mismatched explicit claim is rejected even though the dispatched manifest still matches current', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true, snapshot_sha256: 'f'.repeat(64) }))

    const second = await runApproval(runDir)
    expect(second.completed).toBe(false)
    expect(second.manifest.type).toBe('user_plan_approval')
    const staleEvents = (await readEvents(runDir)).filter((e) => e.kind === 'user_approval_result_stale')
    expect(staleEvents).toHaveLength(1)
    const savedState = await loadFreshState(runDir)
    expect(savedState.task.user_plan_approved_snapshot_sha256).toBeUndefined()
  })

  it('honors an OPTIONAL snapshot_sha256 field on the result — a matching explicit claim completes normally', async () => {
    const runDir = await seedApprovedReadyRun()
    const first = await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true, snapshot_sha256: first.manifest.snapshot_sha256 }))

    const second = await runApproval(runDir)
    expect(second.completed).toBe(true)
    expect(second.state.task.user_plan_approved_snapshot_sha256).toBe(first.manifest.snapshot_sha256)
  })
})

// ── Step 2: feedback routing ─────────────────────────────────────────────────

describe('runProgressApprovalStage — unit-ID feedback routes directly to owner shards', () => {
  it('a single affected unit id records a review_rewrite_requested event scoped to ONLY that unit, origin "user"', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({
      approved: false, feedback: 'be more specific', affected_unit_ids: [U_LIB_2],
    }))
    await runApproval(runDir)

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
    expect(events).toHaveLength(1)
    expect(events[0].shard_id).toBe('library-01')
    expect(events[0].allowed_unit_ids).toEqual([U_LIB_2])
    expect(events[0].requested_by).toBe('user')
    expect(events[0].feedback).toContain('be more specific')
  })

  it('affected units spanning two shards create two separate scoped rewrite requests', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({
      approved: false, feedback: 'both need work', affected_unit_ids: [U_LIB_2, U_BIWEB],
    }))
    await runApproval(runDir)

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
    expect(events).toHaveLength(2)
    const byShardId = Object.fromEntries(events.map((e) => [e.shard_id, e.allowed_unit_ids]))
    expect(byShardId['library-01']).toEqual([U_LIB_2])
    expect(byShardId['biweb-01']).toEqual([U_BIWEB])
  })

  it('an unknown unit id throws and persists no rewrite events or stage resets', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({
      approved: false, feedback: 'bogus target', affected_unit_ids: ['no-such-unit'],
    }))
    await expect(runApproval(runDir)).rejects.toThrow(/no-such-unit/)

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
    expect(events).toHaveLength(0)
    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.review.status).toBe('completed')
  })
})

describe('runProgressApprovalStage — unscoped feedback pauses for scope (never guesses a shard)', () => {
  it('unscoped feedback writes spawn_manifest_user_feedback_scope.json with the exact 4-field shape', async () => {
    const runDir = await seedApprovedReadyRun()
    const first = await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'this whole thing feels thin' }))

    const second = await runApproval(runDir)
    expect(second.completed).toBe(false)
    expect(second.manifest.type).toBe('user_feedback_scope')
    expect(Object.keys(second.manifest).sort()).toEqual(['feedback', 'request_id', 'snapshot_sha256', 'type'])
    expect(second.manifest.snapshot_sha256).toBe(first.manifest.snapshot_sha256)
    expect(second.manifest.feedback).toBe('this whole thing feels thin')

    const expectedRequestId = computeFeedbackScopeRequestId({ snapshotSha256: second.manifest.snapshot_sha256, feedback: second.manifest.feedback })
    expect(second.manifest.request_id).toBe(expectedRequestId)
    expect(sha256Bytes(canonicalLeanJson({ snapshot_sha256: second.manifest.snapshot_sha256, feedback: second.manifest.feedback }))).toBe(expectedRequestId)

    // No routing/reset happened yet — still paused, waiting on scope.
    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.test_plan.status).toBe('completed')
    expect(savedState.task.stages.review.status).toBe('completed')
  })

  it('a valid scope:"units" result routes to the owner shard, consuming both the scope manifest and result', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'fix the export unit' }))
    const scopeDispatch = await runApproval(runDir)
    expect(scopeDispatch.manifest.type).toBe('user_feedback_scope')

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id,
      snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'units',
      affected_unit_ids: [U_LIB_3],
    }))

    const routed = await runApproval(runDir)
    expect(routed.completed).toBe(false)
    expect(routed.manifest.type).toBe('user_plan_revision')
    expect(existsSync(SCOPE_MANIFEST_PATH(runDir))).toBe(false)
    expect(existsSync(SCOPE_RESULT_PATH(runDir))).toBe(false)

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
    expect(events).toHaveLength(1)
    expect(events[0].shard_id).toBe('library-01')
    expect(events[0].allowed_unit_ids).toEqual([U_LIB_3])
    expect(events[0].requested_by).toBe('user')
  })

  it('scope:"units" with an empty affected_unit_ids list throws (non-empty required) — files survive the throw (Important 3)', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'vague' }))
    const scopeDispatch = await runApproval(runDir)

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'units', affected_unit_ids: [],
    }))
    await expect(runApproval(runDir)).rejects.toThrow(/non-empty/)

    // An invalid-but-fresh result must not destroy the pending question.
    expect(existsSync(SCOPE_MANIFEST_PATH(runDir))).toBe(true)
    expect(existsSync(SCOPE_RESULT_PATH(runDir))).toBe(true)
  })

  it('scope:"units" naming an id outside manifest.json throws — files survive the throw (Important 3)', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'vague' }))
    const scopeDispatch = await runApproval(runDir)

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'units', affected_unit_ids: ['ghost-unit'],
    }))
    await expect(runApproval(runDir)).rejects.toThrow(/ghost-unit/)

    expect(existsSync(SCOPE_MANIFEST_PATH(runDir))).toBe(true)
    expect(existsSync(SCOPE_RESULT_PATH(runDir))).toBe(true)
  })

  it('an unknown scope value throws WITHOUT destroying the round-trip — a corrected resubmission then routes normally (Important 3)', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'vague' }))
    const scopeDispatch = await runApproval(runDir)

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'bogus', affected_unit_ids: [],
    }))
    await expect(runApproval(runDir)).rejects.toThrow(/unknown scope/)
    expect(existsSync(SCOPE_MANIFEST_PATH(runDir))).toBe(true)
    expect(existsSync(SCOPE_RESULT_PATH(runDir))).toBe(true)

    // Corrected resubmission (same request_id/snapshot_sha256, valid scope) routes.
    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'units', affected_unit_ids: [U_LIB_3],
    }))
    const routed = await runApproval(runDir)
    expect(routed.manifest.type).toBe('user_plan_revision')
    expect(existsSync(SCOPE_MANIFEST_PATH(runDir))).toBe(false)
    expect(existsSync(SCOPE_RESULT_PATH(runDir))).toBe(false)
  })

  it('MINOR (a): a missing dispatched scope manifest (missing_manifest) falls back to the base approval manifest, never sourcing feedback from the untrusted submitted result', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'vague' }))
    const scopeDispatch = await runApproval(runDir)

    // The dispatched scope manifest is gone — only the (untrusted) result remains.
    rmSync(SCOPE_MANIFEST_PATH(runDir))
    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'units', affected_unit_ids: [U_LIB_3], feedback: 'untrusted injected text',
    }))

    const reissued = await runApproval(runDir)
    expect(reissued.manifest.type).toBe('user_plan_approval')
    expect(reissued.manifest).not.toHaveProperty('feedback')
    // Never routed on an untrusted feedback source.
    expect((await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')).toHaveLength(0)
  })

  it('a mismatched request_id is rejected as USER_FEEDBACK_SCOPE_STALE — the stale result is preserved and a fresh manifest is reissued', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'vague' }))
    const scopeDispatch = await runApproval(runDir)

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: 'not-the-right-id', snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'units', affected_unit_ids: [U_LIB_3],
    }))

    const reissued = await runApproval(runDir)
    expect(reissued.completed).toBe(false)
    expect(reissued.manifest.type).toBe('user_feedback_scope')
    expect(reissued.manifest.request_id).toBe(scopeDispatch.manifest.request_id) // unchanged inputs -> identical reissue

    // Preserved, not consumed.
    expect(existsSync(SCOPE_RESULT_PATH(runDir))).toBe(true)

    const staleEvents = (await readEvents(runDir)).filter((e) => e.kind === 'user_feedback_scope_stale')
    expect(staleEvents).toHaveLength(1)
    expect(staleEvents[0].reason).toBe('request_id_mismatch')

    // Never routed.
    expect((await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')).toHaveLength(0)
  })

  it('a mismatched snapshot_sha256 is rejected as USER_FEEDBACK_SCOPE_STALE with reason snapshot_mismatch', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'vague' }))
    const scopeDispatch = await runApproval(runDir)

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: 'f'.repeat(64),
      scope: 'units', affected_unit_ids: [U_LIB_3],
    }))

    await runApproval(runDir)
    const staleEvents = (await readEvents(runDir)).filter((e) => e.kind === 'user_feedback_scope_stale')
    expect(staleEvents).toHaveLength(1)
    expect(staleEvents[0].reason).toBe('snapshot_mismatch')
  })

  it('scope:"header_source" with a non-empty affected_unit_ids list throws — files survive the throw (Important 3)', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'the header text is wrong' }))
    const scopeDispatch = await runApproval(runDir)

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'header_source', affected_unit_ids: [U_LIB_1],
    }))
    await expect(runApproval(runDir)).rejects.toThrow(/empty/)
    expect(existsSync(SCOPE_MANIFEST_PATH(runDir))).toBe(true)
    expect(existsSync(SCOPE_RESULT_PATH(runDir))).toBe(true)
  })

  it('scope:"header_source" blocks approval with USER_FEEDBACK_HEADER_SOURCE_REQUIRED and never dispatches a planner rewrite', async () => {
    const runDir = await seedApprovedReadyRun()
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'the source plan itself is wrong' }))
    const scopeDispatch = await runApproval(runDir)

    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'header_source', affected_unit_ids: [],
    }))

    let caught = null
    try {
      await runApproval(runDir)
    } catch (err) {
      caught = err
    }
    expect(caught).toBeTruthy()
    expect(caught.code).toBe(USER_FEEDBACK_HEADER_SOURCE_REQUIRED)
    expect(existsSync(join(runDir, 'user_feedback_header_source_block.json'))).toBe(true)
    expect((await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')).toHaveLength(0)

    // Non-waivable STOP — stages are not reset.
    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.test_plan.status).toBe('completed')
    expect(savedState.task.stages.review.status).toBe('completed')
  })
})

// ── Post-review fix: IMPORTANT 2 — a header_source block must stay blocked
// on resume until the digest actually changes ───────────────────────────────

describe('runProgressApprovalStage — header_source block resumability (Important 2)', () => {
  async function driveToHeaderSourceBlock(runDir) {
    await runApproval(runDir)
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: false, feedback: 'the header text itself is wrong' }))
    const scopeDispatch = await runApproval(runDir)
    writeFileSync(SCOPE_RESULT_PATH(runDir), JSON.stringify({
      request_id: scopeDispatch.manifest.request_id, snapshot_sha256: scopeDispatch.manifest.snapshot_sha256,
      scope: 'header_source', affected_unit_ids: [],
    }))
    let caught = null
    try {
      await runApproval(runDir)
    } catch (err) {
      caught = err
    }
    expect(caught?.code).toBe(USER_FEEDBACK_HEADER_SOURCE_REQUIRED)
    return scopeDispatch.manifest.snapshot_sha256
  }

  it('resume at the SAME digest re-blocks with USER_FEEDBACK_HEADER_SOURCE_REQUIRED — no new result files needed', async () => {
    const runDir = await seedApprovedReadyRun()
    const blockedDigest = await driveToHeaderSourceBlock(runDir)

    const block = JSON.parse(readFileSync(join(runDir, 'user_feedback_header_source_block.json'), 'utf8'))
    expect(block.snapshot_sha256).toBe(blockedDigest)

    let caughtAgain = null
    try {
      await runApproval(runDir)
    } catch (err) {
      caughtAgain = err
    }
    expect(caughtAgain?.code).toBe(USER_FEEDBACK_HEADER_SOURCE_REQUIRED)
    expect(existsSync(join(runDir, 'user_feedback_header_source_block.json'))).toBe(true)

    // approved:true must never sail through at the same digest.
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true }))
    let caughtOnApprove = null
    try {
      await runApproval(runDir)
    } catch (err) {
      caughtOnApprove = err
    }
    expect(caughtOnApprove?.code).toBe(USER_FEEDBACK_HEADER_SOURCE_REQUIRED)
    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.user_plan_approval.status).not.toBe('completed')
  })

  it('resume after the digest changes clears the block and dispatches a fresh approval manifest — an approved:true written WHILE blocked hits the stale funnel and is moved aside, never laundered through', async () => {
    const runDir = await seedApprovedReadyRun()
    await driveToHeaderSourceBlock(runDir)

    // An approval was written WHILE the block was active (e.g. a UI still
    // showing the pre-block approval page) — it just sits there, unconsumed,
    // since assertNoActiveHeaderSourceBlock throws before user_approval_result.json
    // is ever looked at.
    writeFileSync(APPROVAL_RESULT_PATH(runDir), JSON.stringify({ approved: true }))

    // Simulate "header/source inputs changed and a fresh cycle succeeded" —
    // directly promote a real content change (the same checkout/promote
    // primitive a planner rewrite uses); this test's concern is purely
    // digest-change detection, not the full rewrite-request wave.
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [U_LIB_1] })
    const text = readFileSync(checkout.stagingPath, 'utf8')
    const blocks = extractUnitBlocks(text)
    const updated = blocks.map((b) => (b.id === U_LIB_1 ? b.text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/, '$1' + '1. [ ] header/source fix applied') : b.text)).join('\n')
    writeFileSync(checkout.stagingPath, updated)
    await promoteProgressShard(runDir, checkout)
    await persistStagesCompleted(runDir, ['test_plan', 'review'])

    // The block clears (digest changed) — but the approval it funnels into
    // is STALE (still implicitly answering the pre-block digest), so it must
    // be rejected and moved aside, never completed.
    const resumed = await runApproval(runDir)
    expect(resumed.completed).toBe(false)
    expect(resumed.manifest.type).toBe('user_plan_approval')
    expect(existsSync(join(runDir, 'user_feedback_header_source_block.json'))).toBe(false)

    expect(existsSync(APPROVAL_RESULT_PATH(runDir))).toBe(false)
    const stalePath = findStaleApprovalResultFile(runDir)
    expect(stalePath).toBeTruthy()
    expect(JSON.parse(readFileSync(stalePath, 'utf8'))).toEqual({ approved: true })

    const savedState = await loadFreshState(runDir)
    expect(savedState.task.stages.user_plan_approval.status).toBe('in_progress')
    expect(savedState.task.user_plan_approved_snapshot_sha256).toBeUndefined()
  })
})

// ── P1 review finding — operator control-file unlinks must fail closed ──────
//
// Six sites in this module (`unlink(...).catch(() => {})`) used to swallow
// EVERY unlink failure, not just the benign "already gone" (ENOENT) case —
// mirrors the exact bug review/reviewExhaustionHandlers.mjs's handleReviewExhausted was already
// fixed for (search "P1 #374"). A silently-swallowed EACCES/EBUSY would let
// the stage sail on to `completeApproval` (or routeUserFeedbackToShards /
// dispatchFeedbackScopeManifest) with the stale control file still sitting
// on disk, ready to be silently re-consumed on a later resume, with nothing
// reported anywhere.
//
// Every one of the six sites is exercised through the SAME shared helper,
// `unlinkIfExists` — so that is the precise seam this suite proves against,
// with a real filesystem non-ENOENT error (directory-in-place, same
// technique as lib/tests/json-io.test.mjs's AC-H-5 tests) rather than a
// mock. An end-to-end fixture (drive runProgressApprovalStage against a
// read-only runDir) was deliberately NOT used: every code path reachable
// after any of the six sites needs to create ANOTHER fresh file directly
// under runDir on the way out (not least unit-commit/commitLock.mjs's
// exclusive `.commit.lock`), so a read-only runDir throws regardless of
// whether unlinkIfExists itself is fixed or still swallowing — it cannot
// distinguish "the unlink failed and correctly propagated" from "the unlink
// was swallowed but a later write failed instead," which would make it a
// false-positive-passing regression guard. Testing the extracted helper
// directly is the one place this fix is actually observable in isolation.
describe('unlinkIfExists — operator control-file unlinks fail closed (P1)', () => {
  const dirs2 = []
  afterEach(() => { while (dirs2.length > 0) rmSync(dirs2.pop(), { recursive: true, force: true }) })

  it('rethrows a non-ENOENT unlink failure instead of swallowing it (directory-in-place → EISDIR/EPERM)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'unlink-if-exists-'))
    dirs2.push(dir)
    const target = join(dir, 'approval_result.json')
    // A non-empty directory at the target path: unlink(2) on it fails with a
    // real, non-ENOENT error (EISDIR on Linux, EPERM on macOS) — never the
    // benign "already gone" case unlinkIfExists is allowed to tolerate.
    mkdirSync(target)
    writeFileSync(join(target, 'keepme'), 'x')

    let caught = null
    try {
      await unlinkIfExists(target)
    } catch (err) {
      caught = err
    }
    expect(caught).toBeTruthy()
    expect(caught.code).not.toBe('ENOENT')
    // The directory (and its contents) must survive — proof nothing silently
    // removed it out from under the failure.
    expect(existsSync(target)).toBe(true)
    expect(existsSync(join(target, 'keepme'))).toBe(true)
  })

  it('tolerates ENOENT — resolves without throwing when the path is already gone', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'unlink-if-exists-'))
    dirs2.push(dir)
    const target = join(dir, 'already-gone.json')
    await expect(unlinkIfExists(target)).resolves.toBeUndefined()
  })

  it('deletes an existing plain file (happy path)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'unlink-if-exists-'))
    dirs2.push(dir)
    const target = join(dir, 'result.json')
    writeFileSync(target, JSON.stringify({ approved: true }))
    await unlinkIfExists(target)
    expect(existsSync(target)).toBe(false)
  })
})

// Companion smoke test: confirms unlinkIfExists is actually wired into a
// real call site and that a downstream disk fault never masquerades as a
// silent success — the stage throws rather than reporting `completed: true`
// with the control file left dangling. Does not attempt to prove the
// failure originates specifically at the unlink call (see the isolation
// note above) — that precise claim is what the unlinkIfExists suite proves.
describe('runProgressApprovalStage — a disk fault during result consumption never silently completes (P1 smoke test)', () => {
  const LEGACY_PLAN_MD = '# Test Progress\n\n## Scenarios\n\n### scenario-01 — Login (P1)\n**Status:** ⏳ Pending\n'

  function makeLegacyApprovalTask(runId) {
    const base = defaultTask(runId, '', 'https://example.com', 'testuser')
    return {
      ...base,
      status: 'in_progress',
      user_plan_approval_iteration: 0,
      flags: { headless: true, skip_confirm: false },
      stages: {
        ...base.stages,
        init: { status: 'completed', started_at: null, completed_at: null },
        knowledge_retrieval: { status: 'completed', started_at: null, completed_at: null },
        dependency_classification: { status: 'completed', started_at: null, completed_at: null },
        test_plan: { status: 'completed', started_at: null, completed_at: null },
        review: { status: 'completed', started_at: null, completed_at: null },
        user_plan_approval: { status: 'in_progress', started_at: null, completed_at: null },
      },
    }
  }

  function seedLegacyApprovalRun(runId) {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'test_progress.md'), LEGACY_PLAN_MD)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(makeLegacyApprovalTask(runId)))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: STRATEGY_TEST_RUN_DIR }))
    writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({ approved: true }))
    return runDir
  }

  it('a read-only runDir causes runApproval to reject, never to resolve with completed:true', async () => {
    const runDir = seedLegacyApprovalRun('LEGACY-UNLINK-EACCES')
    const approvalPath = APPROVAL_RESULT_PATH(runDir)
    chmodSync(runDir, 0o555)
    try {
      await expect(runApproval(runDir)).rejects.toThrow()
    } finally {
      chmodSync(runDir, 0o755)
    }

    // Never silently swallowed-and-continued: the control file is still on
    // disk and the stage was never marked completed.
    expect(existsSync(approvalPath)).toBe(true)
    const savedTask = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(savedTask.stages.user_plan_approval.status).not.toBe('completed')
    expect(savedTask.user_plan_approved_snapshot_sha256).toBeUndefined()
  })
})

describe('classifyFeedbackScopeResult (pure)', () => {
  it('classifies a matching manifest/result pair as valid', () => {
    const dispatchedManifest = { request_id: 'r1', snapshot_sha256: 's1', feedback: 'f' }
    const scopeResult = { request_id: 'r1', snapshot_sha256: 's1' }
    expect(classifyFeedbackScopeResult({ dispatchedManifest, scopeResult, currentSnapshotSha256: 's1' }).code).toBeNull()
  })

  it('classifies a request_id mismatch as stale', () => {
    const dispatchedManifest = { request_id: 'r1', snapshot_sha256: 's1', feedback: 'f' }
    const scopeResult = { request_id: 'r2', snapshot_sha256: 's1' }
    const result = classifyFeedbackScopeResult({ dispatchedManifest, scopeResult, currentSnapshotSha256: 's1' })
    expect(result.code).toBe(USER_FEEDBACK_SCOPE_STALE)
    expect(result.reason).toBe('request_id_mismatch')
  })

  it('classifies a snapshot digest mismatch as stale', () => {
    const dispatchedManifest = { request_id: 'r1', snapshot_sha256: 's1', feedback: 'f' }
    const scopeResult = { request_id: 'r1', snapshot_sha256: 's2' }
    const result = classifyFeedbackScopeResult({ dispatchedManifest, scopeResult, currentSnapshotSha256: 's1' })
    expect(result.code).toBe(USER_FEEDBACK_SCOPE_STALE)
    expect(result.reason).toBe('snapshot_mismatch')
  })
})

it('rejects an approval of another presentation even when the Markdown snapshot digest is identical', async () => {
  const { proseFixture, approveProseFixture } = await import('../progress-tracking/proseLifecycle.fixtures.mjs')
  const { initializeProgressStore } = await import('../../lib/progress-tracking/progressStore.mjs')
  const { mkdtemp, mkdir, writeFile, readFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = await mkdtemp(join(tmpdir(), 'prose-approval-digest-'))
  try {
    const ctx = proseFixture()
    await mkdir(join(dir, 'context'), { recursive: true })
    await writeFile(join(dir, 'context/qa_plan_input.md'), ctx.sourcePlanBytes)
    await writeFile(join(dir, 'coverage_execution_manifest.json'), JSON.stringify(ctx.coverageManifest))
    await initializeProgressStore(dir, ctx)
    await approveProseFixture(dir, ctx, { run_id: 'test', stages: { test_plan: { status: 'completed' }, user_plan_approval: { status: 'in_progress' } } })
    const task = JSON.parse(await readFile(join(dir, 'task.json'), 'utf8'))
    await writeFile(join(dir, 'spawn_manifest_user_approval.json'), JSON.stringify({ snapshot_sha256: task.user_plan_approved_snapshot_sha256, checkpoint_presentation: { sha256: 'e'.repeat(64) } }))
    await writeFile(join(dir, 'user_approval_result.json'), JSON.stringify({ approved: true, snapshot_sha256: task.user_plan_approved_snapshot_sha256 }))
    await expect(runProgressApprovalStage({ task, run: { run_id: 'test' } }, { runDir: dir })).rejects.toMatchObject({ type: 'SpawnSignal' })
    expect(await readFile(join(dir, 'events.jsonl'), 'utf8')).toContain('user_approval_result_stale')
  } finally { await rm(dir, { recursive: true, force: true }) }
})
