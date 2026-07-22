// Task 14 (Increment 3) Step 3/4 — failing stage tests for runShardedReviewStage.
// Drives the REAL canonical progress store (via runProgressPlanningStage, exactly
// as a real coverage-contract v2 run would produce it) against a real temp run
// dir — not mocks — because the point of this stage is the disk-derived
// dispatch/settle/promote state machine (staging, canonical promotion, attempt
// counting off events.jsonl, the three separate counters).

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadState } from '../../lib/run-context/workflowState.mjs'
import { readEvents, appendReviewRewriteRequestedEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import { runProgressPlanningStage } from '../../lib/pipeline/progressPlanningStage.mjs'
import { checkoutProgressShard, promoteProgressShard } from '../../lib/progress-tracking/progressStore.mjs'
import {
  runShardedReviewStage, legacyReviewResultFile, reviewResultSummaryFile,
} from '../../lib/review/shardedReviewStage.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { localApplicableRubrics, headerApplicableRubrics } from '../../lib/review/reviewRubrics.mjs'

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
  const dir = mkdtempSync(join(tmpdir(), 'sharded-review-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop(), { recursive: true, force: true })
})

function seedRun() {
  const runDir = makeRunDir()
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_INFO))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS))
  return runDir
}

async function loadFreshState(runDir) {
  return loadState(runDir, { runId: 'CC-REVIEW', qaPlanPath: '', envs: null, flags: {} })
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

// Drive the planner wave(s) to completion, filling every unit's Setup — produces
// a real canonical test_progress/ tree with pristine (non-empty) shard content.
async function completeBasePlanningWave(runDir) {
  const wave1 = await runPlanningWave(runDir)
  for (const shardId of ['library-01', 'biweb-01', 'webstation-01']) {
    const req = findPlanningRequestForShard(wave1, shardId)
    const text = readFileSync(req.openclaw.args.output_file, 'utf8')
    const blocks = extractUnitBlocks(text)
    const updated = blocks.map((b) => b.text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/, `$1${1}. [ ] Fill ${b.id}`)).join('\n')
    writeFileSync(req.openclaw.args.output_file, updated)
  }
  const wave2 = await runPlanningWave(runDir)
  expect(wave2.completed).toBe(true)
}

// Ensure run.json carries strategy_test_run_dir (buildPreamble requires it).
function seedRunJson(runDir) {
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'CC-REVIEW', strategy_test_run_dir: STRATEGY_TEST_RUN_DIR, started_at: new Date().toISOString() }))
}

async function reviewOnce(runDir) {
  seedRunJson(runDir)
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
  writeFileSync(req.openclaw.args.output_file, JSON.stringify(result))
}

// Simulates "the planner rewrote this shard" — a real checkout/promote cycle
// through progressStore.mjs (not a mock) that changes ONE unit's Setup text so
// the shard's canonical bytes (and therefore its review target_sha256) change.
async function mutateShardContent(runDir, shardId, unitId, marker) {
  const checkout = await checkoutProgressShard(runDir, shardId, { actor: 'planner', allowedUnitIds: [unitId] })
  const text = readFileSync(checkout.stagingPath, 'utf8')
  const blocks = extractUnitBlocks(text)
  const updated = blocks.map((b) => (b.id === unitId ? b.text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/, `$1${1}. [ ] ${marker}`) : b.text)).join('\n')
  writeFileSync(checkout.stagingPath, updated)
  await promoteProgressShard(runDir, checkout)
}

async function seedReviewedRun() {
  const runDir = seedRun()
  await completeBasePlanningWave(runDir)
  return runDir
}

// Build a passing (or failing) result object for a given wave's dispatched
// target, using the EXACT input_hashes the stage embedded in the request task
// prompt (so settling accepts it as matching current content).
function extractExpectedHashesFromPrompt(prompt) {
  const match = prompt.match(/"input_hashes":\s*(\{[\s\S]*?\n\s*\})/)
  return JSON.parse(match[1])
}

function buildPassingLocalResult(shardId, prompt) {
  const scores = Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 10]))
  return {
    target: { kind: 'shard', shard_id: shardId },
    input_hashes: extractExpectedHashesFromPrompt(prompt),
    scores, findings: [], verdict: 'PASS',
  }
}

function buildFailingLocalResult(shardId, prompt, message = 'too vague') {
  const scores = Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 2]))
  return {
    target: { kind: 'shard', shard_id: shardId },
    input_hashes: extractExpectedHashesFromPrompt(prompt),
    scores, findings: [{ rubric_id: 'step_specificity', message, shard_id: shardId, unit_ids: [] }],
    verdict: 'FAIL',
  }
}

function buildPassingHeaderResult(prompt) {
  const scores = Object.fromEntries(headerApplicableRubrics().map((r) => [r.id, 10]))
  return { target: { kind: 'header' }, input_hashes: extractExpectedHashesFromPrompt(prompt), scores, findings: [], verdict: 'PASS' }
}

function buildFailingHeaderResult(prompt, classification = 'source_data') {
  const scores = Object.fromEntries(headerApplicableRubrics().map((r) => [r.id, 2]))
  return {
    target: { kind: 'header' },
    input_hashes: extractExpectedHashesFromPrompt(prompt),
    scores,
    findings: [{ rubric_id: 'object_inventory', message: 'prerequisite missing exact name', classification, unit_ids: [] }],
    verdict: 'FAIL',
  }
}

async function stageAllPassing(wave) {
  for (const shardId of ['library-01', 'biweb-01', 'webstation-01']) {
    const req = findReviewRequest(wave, shardId)
    stageResult(wave, shardId, buildPassingLocalResult(shardId, req.openclaw.args.task))
  }
  const headerReq = findReviewRequest(wave, 'header')
  stageResult(wave, 'header', buildPassingHeaderResult(headerReq.openclaw.args.task))
}

// ── Dispatch shape ───────────────────────────────────────────────────────────

describe('runShardedReviewStage — initial dispatch', () => {
  it('dispatches one independent request per target (header + every shard), each targeting its own JSON staging path', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)

    expect(wave.spawned).toBe(true)
    const targetIds = wave.manifest.requests.map((r) => r.target_id).sort()
    expect(targetIds).toEqual(['biweb-01', 'header', 'library-01', 'webstation-01'])

    for (const r of wave.manifest.requests) {
      expect(r.openclaw.agentName).toBe('qa-test-reviewer')
      expect(r.openclaw.args.output_format).toBe('json')
      expect(r.openclaw.args.output_file).toContain(join('.staging', 'reviews', 'test-plan'))
      expect(r.openclaw.args.output_file.endsWith(`${r.target_id}.json`)).toBe(true)
      expect(Buffer.byteLength(r.openclaw.args.task, 'utf8')).toBeLessThanOrEqual(64 * 1024)
    }
    const outputFiles = wave.manifest.requests.map((r) => r.openclaw.args.output_file)
    expect(new Set(outputFiles).size).toBe(4)
  })

  it('a shard request embeds exactly matching input_hashes for that shard\'s current content', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    const req = findReviewRequest(wave, 'library-01')
    const hashes = extractExpectedHashesFromPrompt(req.openclaw.args.task)
    for (const key of ['target_sha256', 'header_sha256', 'manifest_slice_sha256', 'source_slice_sha256', 'objects_slice_sha256', 'rubric_sha256']) {
      expect(hashes[key]).toMatch(/^[0-9a-f]{64}$/)
    }
  })

  it('the header request\'s target_sha256 equals its header_sha256', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    const req = findReviewRequest(wave, 'header')
    const hashes = extractExpectedHashesFromPrompt(req.openclaw.args.task)
    expect(hashes.target_sha256).toBe(hashes.header_sha256)
  })

  it('records exactly one review_dispatched event per target, each with attempt 1', async () => {
    const runDir = await seedReviewedRun()
    await reviewOnce(runDir)
    const events = (await readEvents(runDir)).filter((e) => e.kind === 'review_dispatched')
    expect(events).toHaveLength(4)
    expect(events.every((e) => e.attempt === 1)).toBe(true)
  })
})

// ── Successful settle / reuse ────────────────────────────────────────────────

describe('runShardedReviewStage — settle + reuse', () => {
  it('promotes every PASS to reviews/test-plan/<target>.json and returns status:passed with reviewFiles, generating the derived summary', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    await stageAllPassing(wave)

    const result = await reviewOnce(runDir)
    expect(result.spawned).toBe(false)
    expect(result.result.status).toBe('passed')
    expect(result.result.reviewFiles.length).toBeGreaterThan(0)

    for (const targetId of ['header', 'library-01', 'biweb-01', 'webstation-01']) {
      const canonicalPath = join(runDir, 'reviews', 'test-plan', `${targetId}.json`)
      expect(existsSync(canonicalPath)).toBe(true)
      const parsed = JSON.parse(readFileSync(canonicalPath, 'utf8'))
      expect(parsed.verdict).toBe('PASS')
      // Canonical bytes are lean (minified, one trailing LF) per plan-shared-context.md.
      expect(readFileSync(canonicalPath, 'utf8')).toBe(canonicalLeanJson(parsed))
    }

    const summaryPath = reviewResultSummaryFile(runDir)
    expect(existsSync(summaryPath)).toBe(true)
    expect(readFileSync(summaryPath, 'utf8')).toContain('PASS')

    // Staging is cleared once promoted.
    for (const targetId of ['header', 'library-01', 'biweb-01', 'webstation-01']) {
      expect(existsSync(join(runDir, '.staging', 'reviews', 'test-plan', `${targetId}.json`))).toBe(false)
    }
  })

  it('a second call reuses every already-passed target (no new dispatch, no new review_dispatched events)', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    await stageAllPassing(wave)
    await reviewOnce(runDir) // settles + promotes -> passed

    const eventsBefore = (await readEvents(runDir)).filter((e) => e.kind === 'review_dispatched')
    const again = await reviewOnce(runDir)
    expect(again.spawned).toBe(false)
    expect(again.result.status).toBe('passed')
    const eventsAfter = (await readEvents(runDir)).filter((e) => e.kind === 'review_dispatched')
    expect(eventsAfter).toHaveLength(eventsBefore.length) // no new dispatch — every target was reused
  })
})

// ── One failed shard -> rewriteRequest for ONLY that shard ──────────────────

describe('runShardedReviewStage — shard FAIL -> rewriteRequest', () => {
  it('one FAILing shard returns rewrite_required with a Task 13-shaped rewriteRequest for ONLY that shard; others are preserved as passed', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)

    stageResult(wave, 'header', buildPassingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task))
    stageResult(wave, 'biweb-01', buildPassingLocalResult('biweb-01', findReviewRequest(wave, 'biweb-01').openclaw.args.task))
    stageResult(wave, 'webstation-01', buildPassingLocalResult('webstation-01', findReviewRequest(wave, 'webstation-01').openclaw.args.task))
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task, 'Setup step lacks selector detail'))

    const result = await reviewOnce(runDir)
    expect(result.spawned).toBe(false)
    expect(result.result.status).toBe('rewrite_required')
    expect(result.result.rewriteRequests).toHaveLength(1)
    const rr = result.result.rewriteRequests[0]
    expect(rr.shardId).toBe('library-01')
    expect(typeof rr.requestId).toBe('string')
    expect(rr.requestId).toMatch(/^[0-9a-f]{64}$/)
    expect(rr.reviewRound).toBe(1)
    expect(rr.feedback).toContain('Setup step lacks selector detail')
    expect(rr.baseShardSha256).toMatch(/^[0-9a-f]{64}$/)

    // The passing shards + header ARE promoted even though library-01 failed.
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'header.json'))).toBe(true)
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'biweb-01.json'))).toBe(true)
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'webstation-01.json'))).toBe(true)
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'library-01.json'))).toBe(false)
  })

  // Guard: settleTarget unlinks a FAILing shard's staging as soon as it settles
  // it — but a stale LATE writer (e.g. a duplicate/retried subagent process
  // still writing to the same output_file after the orchestrator already moved
  // on) can repopulate that same staging path with ANOTHER valid FAIL for the
  // identical, unchanged digest. Without a guard this would silently burn a
  // second review round for content that was already handled once.
  it('a stale late writer repopulating the SAME digest\'s staging after it was already settled does NOT burn a second review round', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    stageResult(wave, 'header', buildPassingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task))
    stageResult(wave, 'biweb-01', buildPassingLocalResult('biweb-01', findReviewRequest(wave, 'biweb-01').openclaw.args.task))
    stageResult(wave, 'webstation-01', buildPassingLocalResult('webstation-01', findReviewRequest(wave, 'webstation-01').openclaw.args.task))
    const libraryReq = findReviewRequest(wave, 'library-01')
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', libraryReq.openclaw.args.task, 'first late write'))

    const first = await reviewOnce(runDir)
    expect(first.result.status).toBe('rewrite_required')
    const firstRequestId = first.result.rewriteRequests[0].requestId
    expect(first.result.rewriteRequests[0].reviewRound).toBe(1)

    // settleTarget already unlinked library-01's staging when it settled the
    // FAIL above — simulate a stale late writer recreating it, for the SAME
    // (unchanged) digest, with different finding text (proving it is genuinely
    // re-parsed, not just skipped as a leftover file).
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', libraryReq.openclaw.args.task, 'second late write — same digest'))

    const second = await reviewOnce(runDir)
    expect(second.spawned).toBe(false)
    expect(second.result.status).toBe('rewrite_required')
    expect(second.result.rewriteRequests).toHaveLength(1)
    // Re-surfaces the SAME already-issued request — never a fresh round 2.
    expect(second.result.rewriteRequests[0].requestId).toBe(firstRequestId)
    expect(second.result.rewriteRequests[0].reviewRound).toBe(1)

    const rewriteEvents = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested' && e.shard_id === 'library-01')
    expect(rewriteEvents).toHaveLength(1) // never a second event for the same digest
  })

  it('persists exactly one review_rewrite_requested event for the failing request', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    stageResult(wave, 'header', buildPassingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task))
    stageResult(wave, 'biweb-01', buildPassingLocalResult('biweb-01', findReviewRequest(wave, 'biweb-01').openclaw.args.task))
    stageResult(wave, 'webstation-01', buildPassingLocalResult('webstation-01', findReviewRequest(wave, 'webstation-01').openclaw.args.task))
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))

    const result = await reviewOnce(runDir)
    const rr = result.result.rewriteRequests[0]
    const events = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
    expect(events).toHaveLength(1)
    expect(events[0].request_id).toBe(rr.requestId)
    expect(events[0].shard_id).toBe('library-01')
  })

  it('a rewriteRequest fed into runProgressPlanningStage is consumed via a matching planner_rewrite_dispatched event', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    stageResult(wave, 'header', buildPassingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task))
    stageResult(wave, 'biweb-01', buildPassingLocalResult('biweb-01', findReviewRequest(wave, 'biweb-01').openclaw.args.task))
    stageResult(wave, 'webstation-01', buildPassingLocalResult('webstation-01', findReviewRequest(wave, 'webstation-01').openclaw.args.task))
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))
    const reviewResult = await reviewOnce(runDir)
    const rr = reviewResult.result.rewriteRequests[0]

    const planWave = await runPlanningWave(runDir, [rr])
    expect(planWave.completed).toBe(false)
    expect(planWave.manifest.requests.map((r) => r.shard_id)).toEqual(['library-01'])

    const events = await readEvents(runDir)
    expect(events.some((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === rr.requestId)).toBe(true)
  })

  it('three valid FAIL->rewrite rounds are allowed; a fourth throws (round budget exhausted)', async () => {
    const runDir = await seedReviewedRun()

    // A round only genuinely advances once the PLANNER rewrites the shard (new
    // content -> new digest) — reviewing UNCHANGED content again would just
    // re-derive the same verdict, so the stage never re-dispatches it (see
    // "awaiting rewrite" below); driving 3 real rounds means mutating the shard
    // between each review, exactly as runProgressPlanningStage would.
    function stagePassingExcept(wave, exceptTargetId) {
      for (const req of wave.manifest.requests) {
        if (req.target_id === exceptTargetId) continue
        if (req.target_id === 'header') stageResult(wave, 'header', buildPassingHeaderResult(req.openclaw.args.task))
        else stageResult(wave, req.target_id, buildPassingLocalResult(req.target_id, req.openclaw.args.task))
      }
    }

    let wave = await reviewOnce(runDir) // initial dispatch (all 4 targets)
    expect(wave.spawned).toBe(true)
    stagePassingExcept(wave, 'library-01')
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))

    const r1 = await reviewOnce(runDir) // round 1
    expect(r1.result.status).toBe('rewrite_required')
    expect(r1.result.rewriteRequests[0].reviewRound).toBe(1)

    // Re-reviewing UNCHANGED content does NOT re-dispatch — it re-surfaces the
    // SAME already-decided rewriteRequest instead of consuming another attempt.
    const stillAwaiting = await reviewOnce(runDir)
    expect(stillAwaiting.spawned).toBe(false)
    expect(stillAwaiting.result.status).toBe('rewrite_required')
    expect(stillAwaiting.result.rewriteRequests[0].requestId).toBe(r1.result.rewriteRequests[0].requestId)

    for (const round of [2, 3]) {
      await mutateShardContent(runDir, 'library-01', U_LIB_1, `round-${round} fix`)
      wave = await reviewOnce(runDir) // fresh digest -> dispatched again
      expect(wave.spawned).toBe(true)
      expect(wave.manifest.requests.map((r) => r.target_id)).toEqual(['library-01'])
      stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))
      const r = await reviewOnce(runDir)
      expect(r.result.status).toBe('rewrite_required')
      expect(r.result.rewriteRequests[0].reviewRound).toBe(round)
    }

    // Round 4: fresh content again, but the 3-round budget is already spent.
    await mutateShardContent(runDir, 'library-01', U_LIB_1, 'round-4 fix')
    wave = await reviewOnce(runDir)
    expect(wave.spawned).toBe(true)
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))
    await expect(reviewOnce(runDir)).rejects.toThrow(/library-01/)

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
    expect(events).toHaveLength(3)
  })
})

// ── Origin-scoped rounds (Task 15 post-review fix, Important 2/3) ──────────
//
// coverage-contract/gateRouter.mjs now ALSO emits `review_rewrite_requested`
// events (tagged `requested_by: 'gate'`) when a structural gate defect is
// routed to a shard's owner. Without origin-scoping, those events would
// silently consume this stage's own `reviewRoundCountFor` budget (Important
// 2) and misattribute the exhaustion message's failure count (Important 3).

describe('runShardedReviewStage — gate-origin rounds never consume review-origin round budget', () => {
  it('3 pre-existing gate-origin rewrite rounds for a shard do not count against that shard\'s review-round budget — a genuine review FAIL still starts at round 1', async () => {
    const runDir = await seedReviewedRun()

    // Simulate 3 prior GATE-driven rewrite rounds for library-01, exactly as
    // coverage-contract/gateRouter.mjs's buildShardRewriteRequests would have
    // recorded them — origin-tagged 'gate', never 'review'.
    for (let round = 1; round <= 3; round += 1) {
      await appendReviewRewriteRequestedEvent(runDir, {
        requestId: `gate-req-${round}`, shardId: 'library-01', allowedUnitIds: [U_LIB_1],
        feedback: `gate round ${round}`, reviewRound: round, baseShardSha256: `gate-digest-${round}`,
        requestedBy: 'gate', timestamp: new Date().toISOString(),
      })
    }

    const wave = await reviewOnce(runDir)
    stageResult(wave, 'header', buildPassingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task))
    stageResult(wave, 'biweb-01', buildPassingLocalResult('biweb-01', findReviewRequest(wave, 'biweb-01').openclaw.args.task))
    stageResult(wave, 'webstation-01', buildPassingLocalResult('webstation-01', findReviewRequest(wave, 'webstation-01').openclaw.args.task))
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))

    const result = await reviewOnce(runDir)
    expect(result.result.status).toBe('rewrite_required')
    // Round 1, not round 4 — the 3 gate-origin events never counted.
    expect(result.result.rewriteRequests[0].reviewRound).toBe(1)

    const reviewOriginEvents = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested' && e.requested_by === 'review')
    expect(reviewOriginEvents).toHaveLength(1)
  })

  it('the review-round exhaustion message only reflects genuine review FAILs — gate-origin rounds never inflate or suppress it (Important 3)', async () => {
    const runDir = await seedReviewedRun()

    // Noise: 5 gate-origin rounds already on record for library-01. If these
    // leaked into review's own round counter, either the exhaustion message's
    // count would be wrong, or review would throw prematurely well before its
    // own 3 genuine FAILs. Neither may happen.
    for (let round = 1; round <= 5; round += 1) {
      await appendReviewRewriteRequestedEvent(runDir, {
        requestId: `gate-noise-${round}`, shardId: 'library-01', allowedUnitIds: [U_LIB_1],
        feedback: `gate noise ${round}`, reviewRound: round, baseShardSha256: `gate-noise-digest-${round}`,
        requestedBy: 'gate', timestamp: new Date().toISOString(),
      })
    }

    function stagePassingExcept(wave, exceptTargetId) {
      for (const req of wave.manifest.requests) {
        if (req.target_id === exceptTargetId) continue
        if (req.target_id === 'header') stageResult(wave, 'header', buildPassingHeaderResult(req.openclaw.args.task))
        else stageResult(wave, req.target_id, buildPassingLocalResult(req.target_id, req.openclaw.args.task))
      }
    }

    let wave = await reviewOnce(runDir)
    stagePassingExcept(wave, 'library-01')
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))
    const r1 = await reviewOnce(runDir)
    expect(r1.result.rewriteRequests[0].reviewRound).toBe(1) // NOT round 6

    for (const round of [2, 3]) {
      await mutateShardContent(runDir, 'library-01', U_LIB_1, `round-${round} fix`)
      wave = await reviewOnce(runDir)
      stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))
      const r = await reviewOnce(runDir)
      expect(r.result.rewriteRequests[0].reviewRound).toBe(round)
    }

    await mutateShardContent(runDir, 'library-01', U_LIB_1, 'round-4 fix')
    wave = await reviewOnce(runDir)
    stageResult(wave, 'library-01', buildFailingLocalResult('library-01', findReviewRequest(wave, 'library-01').openclaw.args.task))
    // Exhausted at the TRUE review-only count (3), not 8 (3 + 5 gate-noise).
    await expect(reviewOnce(runDir)).rejects.toThrow(/shard "library-01" failed review 3 time\(s\)/)

    const reviewOriginEvents = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested' && e.requested_by === 'review')
    expect(reviewOriginEvents).toHaveLength(3)
  })
})

// ── Header FAIL -> blocked ────────────────────────────────────────────────────

describe('runShardedReviewStage — header FAIL -> blocked', () => {
  it('a failing header review returns status:blocked with a classification, without touching any shard', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    stageResult(wave, 'header', buildFailingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task, 'builder_defect'))
    // Shards are left UNSTAGED entirely — header failure must never even need them.

    const result = await reviewOnce(runDir)
    expect(result.spawned).toBe(false)
    expect(result.result.status).toBe('blocked')
    expect(result.result.classification).toBe('builder_defect')
    expect(result.result.findings).toHaveLength(1)

    // Never resets/promotes any shard as a side effect of a header block.
    for (const shardId of ['library-01', 'biweb-01', 'webstation-01']) {
      expect(existsSync(join(runDir, 'reviews', 'test-plan', `${shardId}.json`))).toBe(false)
    }
  })

  it('classifies source_data when no finding claims builder_defect', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    stageResult(wave, 'header', buildFailingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task, 'source_data'))
    const result = await reviewOnce(runDir)
    expect(result.result.classification).toBe('source_data')
  })
})

// ── Oversized / invalid staged results — review-dispatch attempt budget ────

describe('runShardedReviewStage — oversized / invalid staged results', () => {
  it('an oversized staged result (> 32 KiB) stays in staging, is never promoted, and produces no rewrite feedback', async () => {
    const runDir = await seedReviewedRun()
    const wave = await reviewOnce(runDir)
    const req = findReviewRequest(wave, 'library-01')
    const huge = buildFailingLocalResult('library-01', req.openclaw.args.task, 'x'.repeat(40 * 1024))
    writeFileSync(req.openclaw.args.output_file, JSON.stringify(huge))
    expect(Buffer.byteLength(readFileSync(req.openclaw.args.output_file, 'utf8'), 'utf8')).toBeGreaterThan(32 * 1024)

    // Other 3 targets pass so only library-01 is in play.
    stageResult(wave, 'header', buildPassingHeaderResult(findReviewRequest(wave, 'header').openclaw.args.task))
    stageResult(wave, 'biweb-01', buildPassingLocalResult('biweb-01', findReviewRequest(wave, 'biweb-01').openclaw.args.task))
    stageResult(wave, 'webstation-01', buildPassingLocalResult('webstation-01', findReviewRequest(wave, 'webstation-01').openclaw.args.task))

    const result = await reviewOnce(runDir)
    expect(result.spawned).toBe(true) // library-01 re-dispatched — it was never validly settled
    expect(result.manifest.requests.map((r) => r.target_id)).toEqual(['library-01'])
    expect(existsSync(join(runDir, 'reviews', 'test-plan', 'library-01.json'))).toBe(false)

    const rewriteEvents = (await readEvents(runDir)).filter((e) => e.kind === 'review_rewrite_requested')
    expect(rewriteEvents).toHaveLength(0) // oversized result never produces rewrite feedback
  })

  it('exhausts the review-dispatch attempt budget after 3 invalid staged attempts and throws on the 4th', async () => {
    const runDir = await seedReviewedRun()

    // Once header/biweb-01/webstation-01 settle to a canonical PASS, they drop out
    // of the dispatch manifest entirely — only library-01 (still invalid) keeps
    // being re-dispatched. One reviewOnce call both settles the prior staging AND
    // (if anything remains pending) dispatches the next attempt.
    function stageWave(wave, { garbleLibrary }) {
      for (const req of wave.manifest.requests) {
        if (req.target_id === 'library-01') {
          if (garbleLibrary) writeFileSync(req.openclaw.args.output_file, 'not valid json at all')
        } else if (req.target_id === 'header') {
          stageResult(wave, 'header', buildPassingHeaderResult(req.openclaw.args.task))
        } else {
          stageResult(wave, req.target_id, buildPassingLocalResult(req.target_id, req.openclaw.args.task))
        }
      }
    }

    let wave = await reviewOnce(runDir) // attempt 1 dispatched (all 4 targets)
    expect(wave.spawned).toBe(true)

    stageWave(wave, { garbleLibrary: true })
    wave = await reviewOnce(runDir) // settle attempt 1 (invalid) -> dispatch attempt 2
    expect(wave.spawned).toBe(true)
    expect(wave.manifest.requests.map((r) => r.target_id)).toEqual(['library-01'])

    stageWave(wave, { garbleLibrary: true })
    wave = await reviewOnce(runDir) // settle attempt 2 (invalid) -> dispatch attempt 3
    expect(wave.spawned).toBe(true)
    expect(wave.manifest.requests.map((r) => r.target_id)).toEqual(['library-01'])

    stageWave(wave, { garbleLibrary: true })
    await expect(reviewOnce(runDir)).rejects.toThrow(/library-01/) // settle attempt 3 (invalid) -> exhausted
  })
})

// ── Path helpers ──────────────────────────────────────────────────────────────

describe('legacyReviewResultFile / reviewResultSummaryFile', () => {
  it('legacyReviewResultFile resolves the v1 root review_result.md path', () => {
    expect(legacyReviewResultFile('/runs/abc')).toBe(join('/runs/abc', 'review_result.md'))
  })

  it('reviewResultSummaryFile resolves the v2 derived summary path under reviews/test-plan/', () => {
    expect(reviewResultSummaryFile('/runs/abc')).toBe(join('/runs/abc', 'reviews', 'test-plan', 'review_result.md'))
  })
})
