// Task 8 (checklist 3, batch orchestration ergonomics, fix A7) — tests for
// commitBatch({ runDir }), the THIRD (best-effort, typed-outcome) verb in the
// prep-batch -> dispatch-batch -> commit-batch lifecycle. Fixture shapes mirror
// dispatchBatch.test.mjs's own `setup`/`authedLanes` helpers (that file's own header
// establishes the precedent: module-local fixtures are reproduced across test files
// rather than exported from the module under test).
//
// Most fixtures here dispatch in parallel (QA_BROWSER_LANES > 1) for historical reasons —
// see the dedicated "serial (laneCount 1) end-to-end" describe block below for genuine
// serial-mode coverage.
//
// Managed requests, serial included, write to `attempts/<gen>/result.json`. Promotion
// counts only generations with a real result file; eagerly-created scratch directories
// do not make an unfinished attempt promotable.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { commitBatch } from '../../lib/batch/commitBatch.mjs'
import { computeBatchHash } from '../../lib/batch/preparedBatch.mjs'
import { stampDispatchAttempt } from '../../lib/dispatch-control/dispatchRequestIdentity.mjs'
import { commitUnit } from '../../lib/unit-commit/atomicUnitCommit.mjs'
import { attemptResultPath, attemptScratchDir, scenarioContainerDir, unitMetaPath } from '../../lib/unit-commit/unitContainer.mjs'

// Every subprocess below goes through spawnResilient rather than raw spawnSync.
//
// WHY. These suites failed only under load from CONCURRENT worktrees, never in
// isolation. The cause is not this repo: on a saturated host every external
// `exec` costs ~0.25s (measured under two concurrent full-suite runs), and a
// `bash run.sh <verb>` invocation execs several processes, so a spawn that takes
// 50ms idle can take seconds. spawnSync then returns `status: null` with EMPTY
// stderr, which reads as "the error message vanished" rather than "the host was
// busy". run.sh's prologue was cut from five execs to two, and spawnResilient
// covers the remaining tail by retrying ONLY when the child produced no exit
// status at all — a child that ran and exited non-zero is never retried, so a
// genuine failure can never be retried into a pass.
//
// BUDGETS. A retry multiplies the worst case, so every test's vitest budget is
// spawns x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS.
// lib/spawnTimeoutBudget.mjs enforces that arithmetic and fails the build when it
// does not hold; the explicit per-test timeouts below exist to satisfy it, not
// because the tests are slow.
const SPAWN_TIMEOUT_MS = 15000
// 2 x MAX_ATTEMPTS x NODE_TIMEOUT_MS + SETUP_HEADROOM_MS
const TWO_SPAWN_BUDGET_MS = 85000
// 3 x MAX_ATTEMPTS x NODE_TIMEOUT_MS + SETUP_HEADROOM_MS
const THREE_SPAWN_BUDGET_MS = 125000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const RUN_SH = resolve(SCRIPT_DIR, '../../run.sh')

const COMPLETED_STAGES = ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']

function scenarioMarkdown(id, title) {
  return `### ${id} — ${title} (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open ${title}
2. [ ] Verify ${title}

**Expected:** ok
**Notes:** none
`
}

// N independent (no depends_on) pending scenarios, WITH test_progress.md — enough lanes to
// dispatch every one of them in a single parallel round.
function setupN(runDir, n, runId) {
  const titles = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of COMPLETED_STAGES) t.stages[k].status = 'completed'
  t.scenarios = Array.from({ length: n }, (_, i) => ({
    id: `scenario-0${i + 1}`, title: titles[i], priority: 'P1', status: 'pending', steps_total: 2, steps_pass: 0,
  }))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  const scenarioBlocks = Array.from({ length: n }, (_, i) => scenarioMarkdown(`scenario-0${i + 1}`, titles[i])).join('\n')
  writeFileSync(join(runDir, 'test_progress.md'), `# Test Progress — ${runId}\n\n## Scenarios\n\n${scenarioBlocks}`)
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

function readEvents(runDir) {
  const p = join(runDir, 'events.jsonl')
  if (!existsSync(p)) return []
  return readFileSync(p, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function scenarioEndCount(runDir, unitId) {
  return readEvents(runDir).filter((e) => e.kind === 'scenario_end' && e.scenario_id === unitId).length
}

function authedLanes(count) {
  return {
    checked_at: Date.now(),
    mode: 'parallel',
    lanes: Array.from({ length: count }, (_, i) => ({
      lane: i + 1, session: `s${i + 1}`, user: `user${i + 1}`, status: 'authed', final_origin: 'https://tec.labs',
    })),
  }
}

function setLanes(count) {
  process.env.QA_BROWSER_LANES = String(count)
  for (let k = 1; k <= count; k += 1) {
    process.env[`QA_LANE_${k}_USER`] = `user${k}`
    process.env[`QA_LANE_${k}_PASS`] = `pass${k}`
  }
}

function readPreparedBatch(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'batches', 'prepared_batch.json'), 'utf8'))
}

function writePreparedBatch(runDir, record) {
  writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(record))
}

function restampPreparedRequest(runDir, request) {
  return stampDispatchAttempt(request, {
    runDir,
    kind: 'scenario',
    unitId: request.unit_id,
    generation: request.generation,
  })
}

function writeResult(path, unitId, status, extra = {}) {
  writeFileSync(path, JSON.stringify({ scenario_id: unitId, status, steps_total: 1, steps_pass: status === 'pass' ? 1 : 0, ...extra }))
}

// Env isolation — commitBatch's transitive batch dependencies merge process.env with
// loadDotenv(), so lane cleanup alone is not enough. Each test owns an empty dotenv root.
const ENV_KEYS = [
  'QA_SKILLS_MAIN_ROOT', 'QA_SKILLS_HOME', 'QA_BROWSER_LANES', 'QA_BROWSER_PARALLEL',
  ...[1, 2, 3, 4, 5].flatMap((k) => [`QA_LANE_${k}_USER`, `QA_LANE_${k}_PASS`]),
]
let savedEnv
let dotenvRoot

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]))
  for (const k of ENV_KEYS) delete process.env[k]
  dotenvRoot = mkdtempSync(join(tmpdir(), 'dotenv-'))
  process.env.QA_SKILLS_MAIN_ROOT = dotenvRoot
  process.env.QA_SKILLS_HOME = dotenvRoot
})

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
  rmSync(dotenvRoot, { recursive: true, force: true })
})

// Seeds a 5-scenario batch (scenario-01..05), dispatched in one parallel round, and
// arranges every request so a subsequent commitBatch call sees ALL FIVE outcomes:
//   scenario-01 -> committed        (a fresh, valid pass result)
//   scenario-02 -> already_committed (pre-committed directly, before commit-batch runs)
//   scenario-03 -> missing_result   (no result written at all)
//   scenario-04 -> invalid_result   (a structurally-bad status)
//   scenario-05 -> stale_generation (a real gen-1 result exists, but the recorded request
//                                    was bumped to gen-2, which never landed)
async function seedFiveOutcomeBatch(runDir, runId = 'CB-MIX') {
  setupN(runDir, 5, runId)
  setLanes(5)
  await prepBatch({ runDir })
  const ensureAuth = vi.fn(async () => authedLanes(5))
  await dispatchBatch({ runDir, ensureAuth })

  const record = readPreparedBatch(runDir)
  const byUnit = Object.fromEntries(record.requests.map((r) => [r.unit_id, r]))

  writeResult(byUnit['scenario-01'].output_path, 'scenario-01', 'pass')

  writeResult(byUnit['scenario-02'].output_path, 'scenario-02', 'pass')
  await commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-02', attempt: 1, generation: 1, parallel: true })

  // scenario-03: deliberately left unwritten.

  writeResult(byUnit['scenario-04'].output_path, 'scenario-04', 'weird-status')

  writeFileSync(attemptResultPath(runDir, 'scenario', 'scenario-05', 1), JSON.stringify({
    scenario_id: 'scenario-05', status: 'pass', steps_total: 1, steps_pass: 1,
  }))
  const eIndex = record.requests.findIndex((r) => r.unit_id === 'scenario-05')
  record.requests[eIndex] = restampPreparedRequest(runDir, {
    ...record.requests[eIndex],
    generation: 2,
    output_path: attemptResultPath(runDir, 'scenario', 'scenario-05', 2),
    scratch_dir: attemptScratchDir(runDir, 'scenario', 'scenario-05', 2),
  })
  record.batch_hash = computeBatchHash(record)
  writePreparedBatch(runDir, record)

  return { record: readPreparedBatch(runDir), byUnit }
}

describe('commitBatch — mixed outcomes (all five in one run)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'mixe-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('reports committed/already_committed/missing_result/invalid_result/stale_generation and exits nonzero', { timeout: 45000 }, async () => {
    await seedFiveOutcomeBatch(runDir)

    const result = await commitBatch({ runDir })
    const byOutcome = Object.fromEntries(result.outcomes.map((o) => [o.unit_id, o]))

    expect(byOutcome['scenario-01'].outcome).toBe('committed')
    expect(byOutcome['scenario-02'].outcome).toBe('already_committed')
    expect(byOutcome['scenario-03'].outcome).toBe('missing_result')
    expect(byOutcome['scenario-04'].outcome).toBe('invalid_result')
    expect(byOutcome['scenario-04'].detail).toBe('RESULT_INVALID')
    expect(byOutcome['scenario-05'].outcome).toBe('stale_generation')

    const record = readPreparedBatch(runDir)
    expect(result.batch_hash).toBe(record.batch_hash)

    // never-rollback: scenario-01 (committed BEFORE scenario-04's failure, in array order)
    // has a real, well-formed meta.json — the later failure did not undo it.
    const metaA = JSON.parse(readFileSync(unitMetaPath(scenarioContainerDir(runDir, 'scenario-01')), 'utf8'))
    expect(metaA.scenario_id).toBe('scenario-01')

    // exit code contract via the CLI subprocess: nonzero (not every outcome settled).
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'commit-batch', runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    const printed = JSON.parse(r.stdout)
    expect(printed.outcomes.find((o) => o.unit_id === 'scenario-03').outcome).toBe('missing_result')
  })
})

describe('commitBatch — serial (laneCount 1) end-to-end', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'seri-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  // A genuine single-lane run keeps serial account/session semantics while using the
  // same managed attempt-output ownership and promotion boundary as wider pools.
  it('prep -> dispatch -> commit-batch promotes the serial attempt result to canonical', async () => {
    setupN(runDir, 1, 'CB-SERIAL')
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })

    const record = readPreparedBatch(runDir)
    expect(record.lane_mode).toBe('serial')
    expect(record.requests[0].output_path).toBe(
      attemptResultPath(runDir, 'scenario', 'scenario-01', 1),
    )

    await dispatchBatch({ runDir })

    writeResult(record.requests[0].output_path, 'scenario-01', 'pass')

    const result = await commitBatch({ runDir })
    expect(result.outcomes).toEqual([{ unit_id: 'scenario-01', outcome: 'committed' }])

    expect(existsSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'))).toBe(true)

    const meta = JSON.parse(readFileSync(unitMetaPath(scenarioContainerDir(runDir, 'scenario-01')), 'utf8'))
    expect(meta.scenario_id).toBe('scenario-01')
  })

  it('passes the prepared request output path to the injected commit boundary', async () => {
    setupN(runDir, 1, 'CB-SOURCE')
    process.env.QA_BROWSER_LANES = '1'
    const sessionOwnerDir = join(runDir, 'exact-batch-owner')
    await prepBatch({ runDir, sessionOwnerDir })
    await dispatchBatch({ runDir })
    const [request] = readPreparedBatch(runDir).requests
    writeResult(request.output_path, request.unit_id, 'pass')
    const commit = vi.fn(async () => {})

    const result = await commitBatch({ runDir, commit, sessionOwnerDir })

    expect(result.outcomes).toEqual([{ unit_id: request.unit_id, outcome: 'committed' }])
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({
      unitId: request.unit_id, generation: request.generation, outputPath: request.output_path,
      sessionOwnerDir,
    }))
  })

  it('commits a retried generation when an older end arrives after its start', async () => {
    setupN(runDir, 1, 'CB-LATE-END')
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })
    await dispatchBatch({ runDir })

    const record = readPreparedBatch(runDir)
    const unitId = record.requests[0].unit_id
    const outputPath = attemptResultPath(runDir, 'scenario', unitId, 2)
    record.requests[0] = restampPreparedRequest(runDir, {
      ...record.requests[0], generation: 2, output_path: outputPath,
      scratch_dir: attemptScratchDir(runDir, 'scenario', unitId, 2),
    })
    record.batch_hash = computeBatchHash(record)
    writePreparedBatch(runDir, record)
    mkdirSync(dirname(outputPath), { recursive: true })
    writeResult(outputPath, unitId, 'pass')
    const events = [
      ...readEvents(runDir),
      { kind: 'scenario_attempt_stalled', stage: 'execution', id: unitId, scenario_id: unitId, attempt: 1 },
      { kind: 'scenario_start', stage: 'execution', id: unitId, scenario_id: unitId, attempt: 2, output_path: outputPath },
      { kind: 'scenario_end', stage: 'execution', id: unitId, scenario_id: unitId, attempt: 1 },
    ]
    writeFileSync(join(runDir, 'events.jsonl'), events.map(JSON.stringify).join('\n') + '\n')

    const result = await commitBatch({ runDir })

    expect(result.outcomes).toEqual([{ unit_id: unitId, outcome: 'committed' }])
    expect(readEvents(runDir)).toContainEqual(expect.objectContaining({
      kind: 'scenario_end', scenario_id: unitId, attempt: 2,
    }))
  })

  it('commits a scenario when an object with the same id ends at the same attempt', async () => {
    setupN(runDir, 1, 'CB-KIND-SCOPE')
    process.env.QA_BROWSER_LANES = '1'
    await prepBatch({ runDir })
    await dispatchBatch({ runDir })
    const [request] = readPreparedBatch(runDir).requests
    writeResult(request.output_path, request.unit_id, 'pass')
    const events = [
      ...readEvents(runDir),
      {
        kind: 'object_end', stage: 'object_creation', id: request.unit_id,
        object_name: request.unit_id, attempt: request.generation,
      },
    ]
    writeFileSync(join(runDir, 'events.jsonl'), events.map(JSON.stringify).join('\n') + '\n')
    const commit = vi.fn(async () => {})

    const result = await commitBatch({ runDir, commit })

    expect(result.outcomes).toEqual([{ unit_id: request.unit_id, outcome: 'committed' }])
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'scenario', unitId: request.unit_id, generation: request.generation,
    }))
  })
})

describe('commitBatch — retry-safe: rerun flips only the fixed unit', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'retr-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('scenario-03 flips to committed; scenario-01/02 stay already_committed with byte-identical meta.json', async () => {
    const { byUnit } = await seedFiveOutcomeBatch(runDir)

    const first = await commitBatch({ runDir })
    expect(first.outcomes.find((o) => o.unit_id === 'scenario-01').outcome).toBe('committed')

    const metaAPath = unitMetaPath(scenarioContainerDir(runDir, 'scenario-01'))
    const metaABefore = readFileSync(metaAPath, 'utf8')
    const endCountABefore = scenarioEndCount(runDir, 'scenario-01')
    expect(endCountABefore).toBe(1)

    // Fix scenario-03's missing result, then re-run commit-batch.
    writeResult(byUnit['scenario-03'].output_path, 'scenario-03', 'pass')
    const second = await commitBatch({ runDir })
    const byOutcome2 = Object.fromEntries(second.outcomes.map((o) => [o.unit_id, o]))

    expect(byOutcome2['scenario-01'].outcome).toBe('already_committed')
    expect(byOutcome2['scenario-02'].outcome).toBe('already_committed')
    expect(byOutcome2['scenario-03'].outcome).toBe('committed')

    // scenario-01's meta.json and its scenario_end event are completely untouched by the rerun.
    expect(readFileSync(metaAPath, 'utf8')).toBe(metaABefore)
    expect(scenarioEndCount(runDir, 'scenario-01')).toBe(endCountABefore)
  })
})

describe('commitBatch — never rolls back an earlier success on a later failure', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'noro-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('a good result committed before a bad one (in request order) stays committed', async () => {
    setupN(runDir, 2, 'CB-ROLLBACK')
    setLanes(2)
    await prepBatch({ runDir })
    await dispatchBatch({ runDir, ensureAuth: vi.fn(async () => authedLanes(2)) })

    const record = readPreparedBatch(runDir)
    const byUnit = Object.fromEntries(record.requests.map((r) => [r.unit_id, r]))
    // scenario-01 is a clean pass (committed first, in request order); scenario-02 (which
    // follows it in the SAME commitBatch loop) is structurally invalid.
    writeResult(byUnit['scenario-01'].output_path, 'scenario-01', 'pass')
    writeResult(byUnit['scenario-02'].output_path, 'scenario-02', 'not-a-real-status')

    const result = await commitBatch({ runDir })
    const byOutcome = Object.fromEntries(result.outcomes.map((o) => [o.unit_id, o]))
    expect(byOutcome['scenario-01'].outcome).toBe('committed')
    expect(byOutcome['scenario-02'].outcome).toBe('invalid_result')

    const meta = JSON.parse(readFileSync(unitMetaPath(scenarioContainerDir(runDir, 'scenario-01')), 'utf8'))
    expect(meta.scenario_id).toBe('scenario-01')
    expect(scenarioEndCount(runDir, 'scenario-01')).toBe(1)
  })
})

describe('commitBatch — not-yet-dispatched batch', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'notd-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('throws BATCH_NOT_DISPATCHED when prep-batch ran but dispatch-batch never did', async () => {
    setupN(runDir, 1, 'CB-NODISPATCH')
    setLanes(1)
    await prepBatch({ runDir })

    await expect(commitBatch({ runDir })).rejects.toMatchObject({ code: 'BATCH_NOT_DISPATCHED' })
    expect(readEvents(runDir).filter((e) => e.kind === 'scenario_end')).toHaveLength(0)
  })

  it('throws NO_PREPARED_BATCH when prep-batch never ran either', async () => {
    setupN(runDir, 1, 'CB-NOPREP')
    await expect(commitBatch({ runDir })).rejects.toMatchObject({ code: 'NO_PREPARED_BATCH' })
  })

  it('rejects a hash-valid managed canonical output before commit', async () => {
    setupN(runDir, 1, 'CB-BAD-PATH')
    setLanes(1)
    await prepBatch({ runDir })
    await dispatchBatch({ runDir })
    const record = readPreparedBatch(runDir)
    record.requests[0].output_path = join(runDir, 'scenarios', 'scenario-01', 'result.json')
    record.batch_hash = computeBatchHash(record)
    writePreparedBatch(runDir, record)
    mkdirSync(dirname(record.requests[0].output_path), { recursive: true })
    writeResult(record.requests[0].output_path, 'scenario-01', 'pass')

    await expect(commitBatch({ runDir })).rejects.toMatchObject({ code: 'MANAGED_OUTPUT_PATH_MISMATCH' })
    expect(existsSync(unitMetaPath(scenarioContainerDir(runDir, 'scenario-01')))).toBe(false)
  })
})

describe('runStage.mjs commit-batch <runDir> (subprocess CLI wiring)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'cli-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('forwards a conflicting --session-owner-dir and fails closed against the prepared owner', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
    setupN(runDir, 1, 'CB-OWNER')
    const pinnedOwner = join(runDir, 'pinned-owner')
    const conflictingOwner = join(runDir, 'other-owner')
    mkdirSync(pinnedOwner)
    mkdirSync(conflictingOwner)
    const env = { ...process.env, RUN_ID: 'CB-OWNER', QA_BROWSER_LANES: '2' }
    expect(spawnResilient(process.execPath, [
      RUNSTAGE, 'prep-batch', runDir, '--session-owner-dir', pinnedOwner,
    ], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }).status).toBe(0)
    expect(spawnResilient(process.execPath, [
      RUNSTAGE, 'dispatch-batch', runDir,
    ], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }).status).toBe(0)
    const request = readPreparedBatch(runDir).requests[0]
    writeResult(request.output_path, request.unit_id, 'pass')

    const r = spawnResilient(process.execPath, [
      RUNSTAGE, 'commit-batch', runDir, '--session-owner-dir', conflictingOwner,
    ], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/SESSION_OWNER_CONFLICT/)
    expect(existsSync(unitMetaPath(scenarioContainerDir(runDir, request.unit_id)))).toBe(false)
  })

  it('exits 0 and prints all-committed outcomes for a fully-resolved batch', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
    setupN(runDir, 1, 'CB-CLI')
    // LANES=2 (no lane creds -> serial-fallback, no auth needed) keeps this on the
    // attempt-path layout — see the module header note on why plain serial is avoided here.
    const env = { ...process.env, RUN_ID: 'CB-CLI', QA_BROWSER_LANES: '2' }
    expect(spawnResilient(process.execPath, [RUNSTAGE, 'prep-batch', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }).status).toBe(0)
    expect(spawnResilient(process.execPath, [RUNSTAGE, 'dispatch-batch', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }).status).toBe(0)

    const record = readPreparedBatch(runDir)
    writeResult(record.requests[0].output_path, 'scenario-01', 'pass')

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'commit-batch', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    const printed = JSON.parse(r.stdout)
    expect(printed.outcomes).toEqual([{ unit_id: 'scenario-01', outcome: 'committed' }])
    expect(r.stdout).not.toContain('playwright-cli')
  })

  it('exits nonzero with BATCH_NOT_DISPATCHED when dispatch-batch never ran', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    setupN(runDir, 1, 'CB-CLI2')
    const env = { ...process.env, RUN_ID: 'CB-CLI2', QA_BROWSER_LANES: '1' }
    expect(spawnResilient(process.execPath, [RUNSTAGE, 'prep-batch', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS }).status).toBe(0)

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'commit-batch', runDir], { env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(2)
    expect(r.stderr).toMatch(/BATCH_NOT_DISPATCHED/)
  })

  it('exits 1 with a usage message when runDir is omitted', { timeout: 45000 }, () => {
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'commit-batch'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(1)
    expect(r.stderr).toMatch(/Usage: runStage\.mjs/)
  })
})

describe('run.sh commit-batch (bash)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'runs-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('commits via the node CLI and prints outcomes', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
    setupN(runDir, 1, 'CB-RUNSH')
    // LANES=2 (serial-fallback) — see module header note; avoids the pre-existing
    // scratch-dir/promote interaction that plain serial (LANES=1) currently hits.
    const env = { ...process.env, QA_BROWSER_LANES: '2' }
    expect(spawnResilient('bash', [RUN_SH, 'prep-batch', runDir], { env, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS }).status).toBe(0)
    expect(spawnResilient('bash', [RUN_SH, 'dispatch-batch', runDir], { env, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS }).status).toBe(0)

    const record = readPreparedBatch(runDir)
    writeResult(record.requests[0].output_path, 'scenario-01', 'pass')

    const r = spawnResilient('bash', [RUN_SH, 'commit-batch', runDir], { env, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(JSON.parse(r.stdout).outcomes[0].outcome).toBe('committed')
  })

  it('requires a runDir argument', () => {
    const r = spawnResilient('bash', [RUN_SH, 'commit-batch'], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/requires a runDir/)
  })

  it('errors on a nonexistent runDir rather than creating one', () => {
    const ghostDir = join(tmpdir(), `commit-batch-ghost-${Date.now()}`)
    const r = spawnResilient('bash', [RUN_SH, 'commit-batch', ghostDir], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/No run found/)
    expect(existsSync(ghostDir)).toBe(false)
  })

  it('takes no options — an extra positional argument is a usage error, never reaching the node CLI', () => {
    setupN(runDir, 1, 'CB-RUNSH2')
    const r = spawnResilient('bash', [RUN_SH, 'commit-batch', runDir, '--force'], { encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS })
    expect(r.status).not.toBe(0)
    expect(r.stderr).toMatch(/takes no options/)
  })
})
