// Task 13 (Increment 3) Step 2 — failing wave/resume tests for
// runProgressPlanningStage. Drives the REAL sharded progress store
// (progress-tracking/progressStore.mjs) against a real temp run dir — not
// mocks — because the whole point of this stage is the disk-derived resume
// state machine (checkout/promote, attempt counting off events.jsonl,
// structural completion gate).

import { describe, it, expect, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { loadState } from '../../lib/run-context/workflowState.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import { validateCanonicalProgress } from '../../lib/progress-tracking/progressStore.mjs'
import { runProgressPlanningStage, computeRewriteRequestId, sortUnitIdsInShardOrder } from '../../lib/pipeline/progressPlanningStage.mjs'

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

const dirs = []
function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'progress-planning-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  vi.unstubAllEnvs()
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
  return loadState(runDir, { runId: 'CC-PLANNING', qaPlanPath: '', envs: null, flags: {} })
}

// Drives one CLI-invocation-equivalent of the stage: returns either
// { completed: true, state } or { completed: false, manifestPath, manifest }.
async function runWave(runDir, rewriteRequests) {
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

function findRequestForShard(wave, shardId) {
  return wave.manifest.requests.find((r) => r.shard_id === shardId)
}

function readStaged(request) {
  return readFileSync(request.dispatch.args.output_file, 'utf8')
}

function writeStaged(request, text) {
  writeFileSync(request.dispatch.args.output_file, text)
}

// Matches the FIRST Setup step line regardless of whether it is still the
// pristine placeholder or an already-edited line from a prior wave — a
// rewrite dispatch edits an already-filled unit again, so the helper must
// not depend on the placeholder text still being present.
const SETUP_STEP_LINE_RE = /(\*\*Setup:\*\*\n)1\. \[ \] .*/

// Simulate the planner filling in ONE unit's Setup, leaving every other unit
// in the same staged shard file byte-identical.
function fillSetup(request, unitId, setupLine) {
  const text = readStaged(request)
  const blocks = extractUnitBlocks(text)
  const updated = blocks.map((b) => (b.id === unitId ? b.text.replace(SETUP_STEP_LINE_RE, `$1${setupLine}`) : b.text)).join('\n')
  writeStaged(request, updated)
}

// Simulate a policy-violating planner edit — touching a runtime-owned field.
function corruptStatus(request, unitId) {
  const text = readStaged(request)
  const blocks = extractUnitBlocks(text)
  const updated = blocks.map((b) => (b.id === unitId ? b.text.replace('**Status:** ⏳ Pending', '**Status:** ✅ Pass') : b.text)).join('\n')
  writeStaged(request, updated)
}

function unitTextIn(shardText, unitId) {
  return extractUnitBlocks(shardText).find((b) => b.id === unitId)?.text
}

// ── One request per pending shard / unique labels+paths / spawn events ─────

describe('runProgressPlanningStage — initial wave', () => {
  it('dispatches one independent request per pending shard, unique labels and output paths, each targeting a staging checkout', async () => {
    const runDir = seedRun()
    const wave = await runWave(runDir)

    expect(wave.completed).toBe(false)
    expect(wave.manifest.requests).toHaveLength(3)

    const shardIds = wave.manifest.requests.map((r) => r.shard_id).sort()
    expect(shardIds).toEqual(['biweb-01', 'library-01', 'webstation-01'])

    const labels = wave.manifest.requests.map((r) => r.dispatch.args.label)
    expect(new Set(labels).size).toBe(3)

    const outputFiles = wave.manifest.requests.map((r) => r.dispatch.args.output_file)
    expect(new Set(outputFiles).size).toBe(3)
    for (const f of outputFiles) {
      expect(f).toContain(join('.staging', 'test_progress'))
      expect(f).not.toBe(join(runDir, 'test_progress.md'))
      expect(f.endsWith('.md')).toBe(true)
    }
    for (const r of wave.manifest.requests) {
      expect(r.dispatch.agentName).toBe('qa-test-planner')
      expect(r.dispatch.args.output_format).toBe('markdown')
      expect(typeof r.dispatch.args.task).toBe('string')
      expect(r.dispatch.args.task.length).toBeGreaterThan(0)
    }
  })

  it('records exactly one spawn event per dispatched shard, each carrying its own attempt number', async () => {
    const runDir = seedRun()
    await runWave(runDir)

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'spawn' && e.stage === 'test_plan')
    expect(events).toHaveLength(3)
    const byShard = new Map(events.map((e) => [e.unit_id, e]))
    expect(byShard.get('library-01').attempt).toBe(1)
    expect(byShard.get('biweb-01').attempt).toBe(1)
    expect(byShard.get('webstation-01').attempt).toBe(1)
  })

  it('a shard\'s prompt embeds its own units/checks and stays well within the 64 KiB ceiling', async () => {
    const runDir = seedRun()
    const wave = await runWave(runDir)
    const req = findRequestForShard(wave, 'library-01')
    expect(req.dispatch.args.task).toContain(`<!-- unit: ${U_LIB_1} -->`)
    expect(req.dispatch.args.task).toContain('chk-001a')
    expect(Buffer.byteLength(req.dispatch.args.task, 'utf8')).toBeLessThanOrEqual(64 * 1024)
  })
})

// ── Successful shard preservation + partial resume ──────────────────────────

describe('runProgressPlanningStage — resume', () => {
  it('preserves an already-promoted shard and re-dispatches ONLY the still-pending ones', async () => {
    const runDir = seedRun()
    const wave1 = await runWave(runDir)

    const libReq = findRequestForShard(wave1, 'library-01')
    fillSetup(libReq, U_LIB_1, '1. [ ] Sign in to Library as {library.admin.user}')
    fillSetup(libReq, U_LIB_2, '1. [ ] Edit the QA-Dash grid')
    fillSetup(libReq, U_LIB_3, '1. [ ] Export QA-Dash to xlsx')
    // biweb-01 / webstation-01 left untouched (still pristine scaffold).

    const wave2 = await runWave(runDir)
    expect(wave2.completed).toBe(false)
    const shardIds2 = wave2.manifest.requests.map((r) => r.shard_id).sort()
    expect(shardIds2).toEqual(['biweb-01', 'webstation-01'])

    // library-01's promoted content is on disk and byte-preserved going forward.
    const promoted = readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8')
    expect(promoted).toContain('Sign in to Library as {library.admin.user}')

    // library-01 gets a SECOND spawn attempt only if re-dispatched — it must not be.
    const libraryEvents = (await readEvents(runDir)).filter((e) => e.kind === 'spawn' && e.unit_id === 'library-01')
    expect(libraryEvents).toHaveLength(1)
  })

  it('completes the stage only once every canonical shard is valid (structural validation gate passes)', async () => {
    const runDir = seedRun()
    const wave1 = await runWave(runDir)
    for (const shardId of ['library-01', 'biweb-01', 'webstation-01']) {
      const req = findRequestForShard(wave1, shardId)
      for (const block of extractUnitBlocks(readStaged(req))) {
        fillSetup(req, block.id, `1. [ ] Fill ${block.id}`)
      }
    }

    const wave2 = await runWave(runDir)
    expect(wave2.completed).toBe(true)
    expect(wave2.state.task.stages.test_plan.status).toBe('completed')

    // Independently re-run the store's own structural validation — the same
    // gate the stage calls right before completing.
    await expect(validateCanonicalProgress(runDir)).resolves.toBeTruthy()
  })

  it('an invalid staged edit (policy violation) is never promoted and the shard stays pending for another attempt', async () => {
    const runDir = seedRun()
    const wave1 = await runWave(runDir)
    const req = findRequestForShard(wave1, 'biweb-01')
    corruptStatus(req, U_BIWEB)

    const wave2 = await runWave(runDir)
    expect(wave2.completed).toBe(false)
    const shardIds = wave2.manifest.requests.map((r) => r.shard_id)
    expect(shardIds).toContain('biweb-01')

    const canonical = readFileSync(join(runDir, 'test_progress', 'shards', 'biweb-01.md'), 'utf8')
    expect(canonical).not.toContain('✅ Pass')

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'spawn' && e.unit_id === 'biweb-01')
    expect(events).toHaveLength(2) // wave1 + the re-dispatch in wave2
  })

  it('a shard exhausts its three-attempt budget and the stage throws rather than dispatching a fourth time', async () => {
    const runDir = seedRun()
    const wave1 = await runWave(runDir)
    // Settle biweb-01/webstation-01 immediately so only library-01 stays in play.
    for (const shardId of ['biweb-01', 'webstation-01']) {
      const req = findRequestForShard(wave1, shardId)
      for (const block of extractUnitBlocks(readStaged(req))) fillSetup(req, block.id, `1. [ ] Fill ${block.id}`)
    }

    // library-01 is never filled — wave2/wave3 keep re-dispatching it (attempts 2, 3).
    const wave2 = await runWave(runDir)
    expect(wave2.manifest.requests.map((r) => r.shard_id)).toEqual(['library-01'])
    await runWave(runDir) // attempt 3

    await expect(runWave(runDir)).rejects.toThrow(/library-01/)

    const events = (await readEvents(runDir)).filter((e) => e.kind === 'spawn' && e.unit_id === 'library-01')
    expect(events).toHaveLength(3)
  })
})

// ── Rewrite requests ─────────────────────────────────────────────────────

describe('runProgressPlanningStage — rewriteRequests', () => {
  async function completeBaseWave(runDir) {
    const wave1 = await runWave(runDir)
    for (const shardId of ['library-01', 'biweb-01', 'webstation-01']) {
      const req = findRequestForShard(wave1, shardId)
      for (const block of extractUnitBlocks(readStaged(req))) fillSetup(req, block.id, `1. [ ] Fill ${block.id}`)
    }
    const wave2 = await runWave(runDir)
    expect(wave2.completed).toBe(true)
  }

  // computeRewriteRequestId itself is a pure hash over WHATEVER allowedUnitIds
  // array it is given — it does NOT sort (sorting into shard order is
  // normalizeRewriteRequest's job, exercised end-to-end below via the live
  // rewrite-request path). This test only proves the hash is a deterministic,
  // 64-hex-char SHA-256 of its five identity fields — same inputs, same id;
  // a changed field, a different id.
  it('computeRewriteRequestId is a deterministic SHA-256 of its five identity fields', () => {
    const a = computeRewriteRequestId({ shardId: 'library-01', allowedUnitIds: [U_LIB_1, U_LIB_2], feedback: 'fix', reviewRound: 1, baseShardSha256: 'abc' })
    const b = computeRewriteRequestId({ shardId: 'library-01', allowedUnitIds: [U_LIB_1, U_LIB_2], feedback: 'fix', reviewRound: 1, baseShardSha256: 'abc' })
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    const different = computeRewriteRequestId({ shardId: 'library-01', allowedUnitIds: [U_LIB_1, U_LIB_2], feedback: 'different feedback', reviewRound: 1, baseShardSha256: 'abc' })
    expect(different).not.toBe(a)
  })

  it('checks out only the named shard/units, includes the validated feedback, and preserves unrelated bytes in the same shard', async () => {
    const runDir = seedRun()
    await completeBaseWave(runDir)

    const canonicalBefore = readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8')
    const u2Before = unitTextIn(canonicalBefore, U_LIB_2)
    const u3Before = unitTextIn(canonicalBefore, U_LIB_3)
    const baseShardSha256 = sha256Bytes(canonicalBefore)

    const rewriteRequests = [{
      shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'The Login step must name the exact fixture.',
      reviewRound: 1, baseShardSha256,
    }]

    const wave = await runWave(runDir, rewriteRequests)
    expect(wave.completed).toBe(false)
    expect(wave.manifest.requests).toHaveLength(1)
    const req = wave.manifest.requests[0]
    expect(req.shard_id).toBe('library-01')
    expect(req.rewrite_request_id).toBe(computeRewriteRequestId({
      shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'The Login step must name the exact fixture.', reviewRound: 1, baseShardSha256,
    }))
    expect(req.dispatch.args.task).toContain('## Previous Review Feedback')
    expect(req.dispatch.args.task).toContain('The Login step must name the exact fixture.')
    // Scoped context: only the allowed unit's own scaffold is embedded.
    expect(req.dispatch.args.task).toContain(`<!-- unit: ${U_LIB_1} -->`)
    expect(req.dispatch.args.task).not.toContain(`<!-- unit: ${U_LIB_2} -->`)

    // Simulate the planner editing ONLY the allowed unit.
    fillSetup(req, U_LIB_1, '1. [ ] Sign in to Library as {library.admin.user} and open QA-Dash by exact name')

    const waveAfter = await runWave(runDir, rewriteRequests)
    expect(waveAfter.completed).toBe(true)

    const canonicalAfter = readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8')
    expect(canonicalAfter).toContain('by exact name')
    // Unrelated units' bytes are preserved exactly.
    expect(unitTextIn(canonicalAfter, U_LIB_2)).toBe(u2Before)
    expect(unitTextIn(canonicalAfter, U_LIB_3)).toBe(u3Before)

    const events = await readEvents(runDir)
    expect(events.some((e) => e.kind === 'review_rewrite_requested' && e.request_id === req.rewrite_request_id)).toBe(true)
    expect(events.some((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === req.rewrite_request_id)).toBe(true)
  })

  it('rejects an edit that reaches outside the rewrite\'s allowedUnitIds — the shard stays pending and unrelated bytes are untouched', async () => {
    const runDir = seedRun()
    await completeBaseWave(runDir)
    const canonicalBefore = readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8')
    const baseShardSha256 = sha256Bytes(canonicalBefore)

    const rewriteRequests = [{ shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'fix U_LIB_1', reviewRound: 1, baseShardSha256 }]
    const wave = await runWave(runDir, rewriteRequests)
    const req = wave.manifest.requests[0]

    // Out-of-scope edit: touches U_LIB_2, which this rewrite never named.
    fillSetup(req, U_LIB_1, '1. [ ] In-scope edit')
    fillSetup(req, U_LIB_2, '1. [ ] Out-of-scope edit')

    const waveAfter = await runWave(runDir, rewriteRequests)
    expect(waveAfter.completed).toBe(false)
    expect(waveAfter.manifest.requests.map((r) => r.shard_id)).toContain('library-01')

    const canonicalAfter = readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8')
    expect(canonicalAfter).toBe(canonicalBefore) // rejected — nothing promoted
  })

  it('a new requestId (different reviewRound/baseShardSha256) starts a fresh 3-attempt budget without resetting review rounds', async () => {
    const runDir = seedRun()
    await completeBaseWave(runDir)
    const canonicalBefore = readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8')
    const baseShardSha256 = sha256Bytes(canonicalBefore)

    const requestA = [{ shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'round 1 feedback', reviewRound: 1, baseShardSha256 }]
    // Exhaust request A's budget — never write a valid edit.
    await runWave(runDir, requestA) // attempt 1
    await runWave(runDir, requestA) // attempt 2
    await runWave(runDir, requestA) // attempt 3
    await expect(runWave(runDir, requestA)).rejects.toThrow() // attempt 4 -> exhausted

    // A NEW request (different reviewRound => different requestId) dispatches fine —
    // its attempt budget is independent of request A's exhausted history.
    const requestB = [{ shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'round 2 feedback', reviewRound: 2, baseShardSha256 }]
    const resultB = await runWave(runDir, requestB)
    expect(resultB.completed).toBe(false)
    expect(resultB.manifest.requests[0].shard_id).toBe('library-01')

    const requestIdA = computeRewriteRequestId({ shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'round 1 feedback', reviewRound: 1, baseShardSha256 })
    const requestIdB = computeRewriteRequestId({ shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'round 2 feedback', reviewRound: 2, baseShardSha256 })
    expect(requestIdA).not.toBe(requestIdB)

    const events = await readEvents(runDir)
    const attemptsA = events.filter((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === requestIdA)
    const attemptsB = events.filter((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === requestIdB)
    expect(attemptsA).toHaveLength(3)
    expect(attemptsB).toHaveLength(1)
    expect(attemptsB[0].attempt).toBe(1)
  })

  // Task 15 post-review fix (Important 2): the origin marker
  // (coverage-contract/gateRouter.mjs's 'gate' vs shardedReviewStage.mjs's
  // 'review') must survive this stage's own normalize/persist round-trip so
  // unit-commit/rewriteRequestEvents.mjs's origin-scoped round counters see it.
  it('forwards requestedBy through to the persisted review_rewrite_requested event\'s requested_by field', async () => {
    const runDir = seedRun()
    await completeBaseWave(runDir)
    const canonicalBefore = readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8')
    const baseShardSha256 = sha256Bytes(canonicalBefore)

    const rewriteRequests = [{
      shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'fix it',
      reviewRound: 1, baseShardSha256, requestedBy: 'gate',
    }]
    await runWave(runDir, rewriteRequests)

    const events = await readEvents(runDir)
    const rr = events.find((e) => e.kind === 'review_rewrite_requested')
    expect(rr.requested_by).toBe('gate')
  })

  it('a stale rewrite request (baseShardSha256 no longer matches canonical bytes) is persisted but not dispatched', async () => {
    const runDir = seedRun()
    await completeBaseWave(runDir)

    const staleRequests = [{ shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'stale', reviewRound: 1, baseShardSha256: 'not-the-real-hash' }]
    const wave = await runWave(runDir, staleRequests)
    // Nothing pending at all — the stale rewrite is skipped and every shard is already valid.
    expect(wave.completed).toBe(true)

    const events = await readEvents(runDir)
    const requestId = computeRewriteRequestId({ shardId: 'library-01', allowedUnitIds: [U_LIB_1], feedback: 'stale', reviewRound: 1, baseShardSha256: 'not-the-real-hash' })
    expect(events.some((e) => e.kind === 'review_rewrite_requested' && e.request_id === requestId)).toBe(true)
    expect(events.some((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === requestId)).toBe(false)
  })
})

// ── sortUnitIdsInShardOrder (Task 14: exported so shardedReviewStage.mjs's own
// rewrite-request builder reuses the IDENTICAL sort, never a second implementation
// that could silently produce a different requestId for the same logical rewrite) ──

describe('sortUnitIdsInShardOrder', () => {
  const shardOrder = ['z-unit', 'a-unit', 'm-unit']

  it('sorts by the shard\'s own order, not lexicographically', () => {
    expect(sortUnitIdsInShardOrder(['a-unit', 'm-unit', 'z-unit'], shardOrder)).toEqual(['z-unit', 'a-unit', 'm-unit'])
  })

  it('is idempotent regardless of input order', () => {
    expect(sortUnitIdsInShardOrder(['m-unit', 'z-unit', 'a-unit'], shardOrder)).toEqual(['z-unit', 'a-unit', 'm-unit'])
    expect(sortUnitIdsInShardOrder(['z-unit', 'a-unit', 'm-unit'], shardOrder)).toEqual(['z-unit', 'a-unit', 'm-unit'])
  })

  it('does not mutate its inputs', () => {
    const input = ['a-unit', 'z-unit']
    const order = [...shardOrder]
    sortUnitIdsInShardOrder(input, order)
    expect(input).toEqual(['a-unit', 'z-unit'])
    expect(order).toEqual(shardOrder)
  })
})

// ── requestId shard-order normalization (load-bearing for Task 14 dedup) ───
//
// The main fixture's library-01 shard happens to list its units in an order
// that is ALSO lexicographic (scenario-001 < scenario-002 < scenario-003), so
// it cannot distinguish "sorted into shard order" from "sorted
// alphabetically." This fixture deliberately lists execution_units with
// scenario-003's unit FIRST, so the shard's own unit_ids order ([Z, A, M]) is
// provably NOT lexicographic — proving the rewrite-request path normalizes
// allowedUnitIds by the shard's OWN order, not by any generic sort, and that
// two callers naming the same units in a different order collapse onto the
// identical requestId (the property Task 14's crash-resume dedup depends on).
describe('runProgressPlanningStage — rewrite requestId shard-order normalization', () => {
  const Z = 'scenario-003--Library-Dashboard--view'
  const A = 'scenario-001--Library-Dashboard--view'
  const M = 'scenario-002--Library-Dashboard--edit'

  function nonLexManifest() {
    return {
      coverage_contract_version: 2,
      source_scenarios: [
        { id: 'scenario-001', title: 'Login flow', priority: 'P1' },
        { id: 'scenario-002', title: 'Grid sort', priority: 'P2' },
        { id: 'scenario-003', title: 'Export to Excel', priority: 'P2' },
      ],
      // Deliberately Z, A, M — not the ids' lexicographic order.
      execution_units: [
        { id: Z, source_scenario_id: 'scenario-003', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
        { id: A, source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
        { id: M, source_scenario_id: 'scenario-002', surface: 'Library-Dashboard', mode: 'edit', kind: 'browser', coverage_depth: 'master' },
      ],
      checks: [
        { check_id: 'chk-z', unit_id: Z, dimension: 'export', value: 'xlsx', fixture_name: 'QA-Dash' },
        { check_id: 'chk-a', unit_id: A, dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
        { check_id: 'chk-m', unit_id: M, dimension: 'edit', value: 'saves', fixture_name: 'QA-Dash' },
      ],
      dependencies: [],
    }
  }

  function seedNonLexRun() {
    const runDir = makeRunDir()
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(nonLexManifest()))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_INFO))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS))
    return runDir
  }

  it('the fixture\'s shard order [Z, A, M] is genuinely NOT lexicographic (sanity check that this fixture can distinguish the two sort strategies)', async () => {
    const runDir = seedNonLexRun()
    await runWave(runDir)
    const manifestJson = JSON.parse(readFileSync(join(runDir, 'test_progress', 'manifest.json'), 'utf8'))
    const shardDescr = manifestJson.shards.find((s) => s.id === 'library-01')
    expect(shardDescr.unit_ids).toEqual([Z, A, M])
    expect([...shardDescr.unit_ids].sort()).not.toEqual(shardDescr.unit_ids)
  })

  it('a rewrite request normalizes allowedUnitIds into SHARD order before hashing — shard-order, reversed, and lexicographic caller input all collapse onto the SAME requestId', async () => {
    const base = { shardId: 'library-01', feedback: 'fix all three', reviewRound: 1 }
    const shardOrderIds = [Z, A, M]
    const reversedIds = [M, A, Z]
    const lexicographicIds = [A, M, Z] // what a WRONG (naive alpha-sort) implementation would normalize to

    async function dispatchAndGetRequestId(allowedUnitIds) {
      const runDir = seedNonLexRun()
      await runWave(runDir) // establishes the canonical shard at its pristine scaffold
      const baseShardSha256 = sha256Bytes(readFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), 'utf8'))
      const wave = await runWave(runDir, [{ ...base, allowedUnitIds, baseShardSha256 }])
      const req = wave.manifest.requests.find((r) => r.shard_id === 'library-01')
      return { requestId: req.rewrite_request_id, baseShardSha256 }
    }

    const shardOrderResult = await dispatchAndGetRequestId(shardOrderIds)
    const reversedResult = await dispatchAndGetRequestId(reversedIds)
    const lexicographicResult = await dispatchAndGetRequestId(lexicographicIds)

    // Every fresh run's pristine scaffold hashes identically, so baseShardSha256
    // is the same across all three — the only variable is allowedUnitIds' input order.
    expect(reversedResult.baseShardSha256).toBe(shardOrderResult.baseShardSha256)
    expect(lexicographicResult.baseShardSha256).toBe(shardOrderResult.baseShardSha256)

    expect(reversedResult.requestId).toBe(shardOrderResult.requestId)
    expect(lexicographicResult.requestId).toBe(shardOrderResult.requestId)

    // ...and the shared result matches computeRewriteRequestId keyed on the
    // shard's OWN order, never a lexicographic sort of the same ids.
    const expectedShardOrderId = computeRewriteRequestId({ ...base, allowedUnitIds: shardOrderIds, baseShardSha256: shardOrderResult.baseShardSha256 })
    const wrongLexicographicId = computeRewriteRequestId({ ...base, allowedUnitIds: lexicographicIds, baseShardSha256: shardOrderResult.baseShardSha256 })
    expect(shardOrderResult.requestId).toBe(expectedShardOrderId)
    expect(shardOrderResult.requestId).not.toBe(wrongLexicographicId)
  })
})


describe('required Library plan access planner boundary', () => {
  it('keeps literal scaffold credentials pending for planning and out of the dispatch manifest', async () => {
    const runDir = seedRun()
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ ...ENV_INFO, library_execution_policy: 'required-five-ai-admin-v1' }))
    for (const lane of [1, 2, 3, 4, 5]) {
      vi.stubEnv(`QA_LANE_${lane}_USER`, `ai-admin-${lane}`)
      vi.stubEnv(`QA_LANE_${lane}_PASS`, 'synthetic-planner-canary')
    }
    const wave = await runWave(runDir)
    expect(wave.completed).toBe(false)
    expect(wave.manifest.requests).toHaveLength(3)
    expect(JSON.stringify(wave.manifest)).not.toContain('synthetic-planner-canary')
    const request = findRequestForShard(wave, 'library-01')
    expect(readStaged(request)).toContain('synthetic-planner-canary')
  })
})
