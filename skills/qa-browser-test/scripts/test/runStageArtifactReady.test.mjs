// Task 7 (coverage-contract v2, ADR 0024 decisions 6-7) — runStage-level proof (temp dir,
// real subprocess) that a producer unit's `artifact_ready` event unblocks a
// `requires_artifact` consumer through the LIVE dispatch gate in runExecution, and that a
// direct-function proof of the same composition (isUnitEligibleInRun) agrees. Bypasses
// test_progress.md via task.json's own `scenarios[]` (the same LEGACY_RESUME path
// runStageExecutionLegacyResume.test.mjs / runStageRetry.test.mjs already exercise) so this
// test is isolated from the (unrelated, out-of-scope-for-Task-7) v2 Markdown-projection
// prompt-building path.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { isUnitEligibleInRun } from '../lib/coverage-contract/v2SchedulerSideEffects.mjs'
import { appendArtifactReadyEvent, readEvents } from '../lib/unit-commit/eventsLogger.mjs'
import { computeScratchFingerprint } from '../lib/coverage-contract/scratchLifecycle.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const NODE = process.execPath

const PRODUCER = 'scenario-04--Library-Report--authoring'
const CONSUMER = 'scenario-04--Library-Report--consumption'
const ENV_BUILD = { env: 'test-env', build: '11.6.0700' }
const FIXTURE_NAME = 'QA-MetricType-Report'

function manifestFixture() {
  return {
    coverage_contract_version: 2,
    env_build_identity: ENV_BUILD,
    source_scenarios: [{ id: 'scenario-04', title: 'Metric formatting', priority: 'P1' }],
    execution_units: [
      { id: PRODUCER, source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: CONSUMER, source_scenario_id: 'scenario-04', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [
      { check_id: 'chk-producer-date', source_scenario_id: 'scenario-04', unit_id: PRODUCER, dimension: 'metric-data-type', value: 'Date', fixture_name: FIXTURE_NAME, coverage_depth: 'master', status_kind: 'required' },
      { check_id: 'chk-consumer-date', source_scenario_id: 'scenario-04', unit_id: CONSUMER, dimension: 'metric-data-type', value: 'Date', fixture_name: FIXTURE_NAME, coverage_depth: 'secondary', status_kind: 'canary' },
    ],
    fixture_groups: [],
    dependencies: [{ from: PRODUCER, to: CONSUMER, type: 'requires_artifact' }],
    expected_counts: { source_scenarios: 1, browser_units: 2, unsupported_units: 0, master_units: 1, secondary_units: 1, checks: 2 },
    warnings: [],
    content_hash: 'test-fixture-hash',
  }
}

function scenarioEntry(id, title) {
  return {
    id, title, priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0,
    lessons_captured: 0, screenshots: [],
    steps: [{ action: 'noop', selector_hint: '', expected_result: 'ok', blocking: false }],
  }
}

function setupRunDir(runDir) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://example.com', user: 'test', project: 'ARTIFACT-READY-1', headless: true,
  }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifestFixture()))

  const base = defaultTask('ARTIFACT-READY-1')
  const task = {
    ...base,
    status: 'in_progress',
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      dependency_classification: { status: 'completed', started_at: null, completed_at: null },
      profile_collection: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      user_plan_approval: { status: 'completed', started_at: null, completed_at: null },
      object_creation: { status: 'completed', started_at: null, completed_at: null },
      execution: { status: 'in_progress', started_at: null, completed_at: null },
    },
    scenarios: [scenarioEntry(PRODUCER, 'Metric formatting — authoring'), scenarioEntry(CONSUMER, 'Metric formatting — consumption')],
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun('ARTIFACT-READY-1'), strategy_test_run_dir: '/tmp/no-strategy',
  }))
}

function writeProducerResult(runDir, status) {
  mkdirSync(join(runDir, 'scenarios', PRODUCER), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', PRODUCER, 'result.json'), JSON.stringify({
    scenario_id: PRODUCER, status, steps_total: 1, steps_pass: status === 'pass' ? 1 : 0,
    knowledge_required: '', observations: [], errors: [], lessons: [], screenshots: [],
    completed_at: '2026-07-15T00:00:00.000Z',
  }))
}

function runExecutionStage(runDir) {
  return spawnResilient(NODE, [RUNSTAGE, 'execution', runDir], { env: { ...process.env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}

function spawnManifestFromStdout(runDir, stdout) {
  const match = stdout.match(/SPAWN_MANIFEST: (.+)/)
  return match ? JSON.parse(readFileSync(match[1].trim(), 'utf8')) : null
}

describe('runExecution (subprocess, temp dir) — typed-dependency gate blocks a requires_artifact consumer', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'read-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('dispatches only the producer while no artifact_ready event exists — the consumer stays blocked', { timeout: 45000 }, () => {
    setupRunDir(runDir)
    // No scenarios/<PRODUCER>/result.json yet — the producer has not run.
    const r = runExecutionStage(runDir)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifest = spawnManifestFromStdout(runDir, r.stdout)
    const dispatchedIds = (manifest.requests || []).map((req) => req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID)
    expect(dispatchedIds).toContain(PRODUCER)
    expect(dispatchedIds).not.toContain(CONSUMER)
  })
})

describe('runExecution (subprocess, temp dir) — artifact_ready unblocks the consumer (Task 7 Step 5 proof)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'read-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('emits artifact_ready when the producer\'s result appears (even with status fail — a later value assertion), then dispatches the consumer', { timeout: 45000 }, () => {
    setupRunDir(runDir)
    writeProducerResult(runDir, 'fail')

    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)

    // 1) artifact_ready was appended with the expected scratch fingerprint.
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    const artifactEvent = events.find((e) => e.kind === 'artifact_ready')
    expect(artifactEvent).toBeDefined()
    expect(artifactEvent.unit_id).toBe(PRODUCER)
    const expectedFingerprint = computeScratchFingerprint({
      unitId: PRODUCER, fixtureName: FIXTURE_NAME, envBuildIdentity: ENV_BUILD, contractVersion: 2,
    })
    expect(artifactEvent.scratch_fingerprint).toBe(expectedFingerprint)

    // 2) the SAME invocation's dispatch gate sees it and selects the consumer — not the
    //    now-terminal (status: fail) producer.
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifest = spawnManifestFromStdout(runDir, r.stdout)
    const dispatchedIds = (manifest.requests || []).map((req) => req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID)
    expect(dispatchedIds).toContain(CONSUMER)
    expect(dispatchedIds).not.toContain(PRODUCER)
  })
})

// ── Task 6 watch-item #2: setup-blocking actually enforced in the live dispatcher ──────
const SOLO = 'scenario-05--Library-Report--authoring'

function soloManifestFixture() {
  return {
    coverage_contract_version: 2,
    env_build_identity: ENV_BUILD,
    source_scenarios: [{ id: 'scenario-05', title: 'Single unit', priority: 'P1' }],
    execution_units: [
      { id: SOLO, source_scenario_id: 'scenario-05', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'chk-solo-date', source_scenario_id: 'scenario-05', unit_id: SOLO, dimension: 'metric-data-type', value: 'Date', fixture_name: FIXTURE_NAME, coverage_depth: 'master', status_kind: 'required' },
    ],
    fixture_groups: [],
    dependencies: [], // no typed edges — isolates setup-blocking from typed-dependency eligibility
    expected_counts: { source_scenarios: 1, browser_units: 1, unsupported_units: 0, master_units: 1, secondary_units: 0, checks: 1 },
    warnings: [],
    content_hash: 'solo-fixture-hash',
  }
}

function setupSoloRunDir(runDir) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://example.com', user: 'test', project: 'SETUP-BLOCK-1', headless: true,
  }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(soloManifestFixture()))

  const base = defaultTask('SETUP-BLOCK-1')
  const task = {
    ...base,
    status: 'in_progress',
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      dependency_classification: { status: 'completed', started_at: null, completed_at: null },
      profile_collection: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      user_plan_approval: { status: 'completed', started_at: null, completed_at: null },
      object_creation: { status: 'completed', started_at: null, completed_at: null },
      execution: { status: 'in_progress', started_at: null, completed_at: null },
    },
    // status: 'error' (not 'pass'/'fail'/'blocked') — looks re-dispatchable by
    // isPendingOrError alone; only the journal-derived setup-block should stop it.
    scenarios: [{ ...scenarioEntry(SOLO, 'Single unit — authoring'), status: 'error' }],
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun('SETUP-BLOCK-1'), strategy_test_run_dir: '/tmp/no-strategy',
  }))
}

function writeJournal(runDir, unitId, events) {
  mkdirSync(join(runDir, 'scenarios', unitId), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', unitId, 'check_journal.json'), JSON.stringify(events))
}

describe('runExecution (subprocess, temp dir) — a setup-check failure blocks further dispatch of the same unit', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'bloc-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('does NOT re-dispatch a unit whose journal shows a setup-kind fail — even though its task status still looks retryable', { timeout: 45000 }, () => {
    setupSoloRunDir(runDir)
    writeJournal(runDir, SOLO, [
      { check_id: `${SOLO}::setup`, kind: 'setup', status: 'fail', attempt: 1, generation: 1, evidence: { console: ['boom'] }, ts: '2026-07-15T00:00:00.000Z' },
    ])

    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)
    // The ONLY unit in this manifest is setup-blocked — nothing is eligible to dispatch.
    expect(r.stdout).not.toMatch(/SPAWN_MANIFEST/)
  })

  it('control: the SAME unit with only a value-kind failure (never blocking) DOES get dispatched', { timeout: 45000 }, () => {
    setupSoloRunDir(runDir)
    writeJournal(runDir, SOLO, [
      { check_id: 'chk-solo-date', kind: 'value', status: 'fail', attempt: 1, generation: 1, evidence: { console: ['mismatch'] }, ts: '2026-07-15T00:00:00.000Z' },
    ])

    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifest = spawnManifestFromStdout(runDir, r.stdout)
    const dispatchedIds = (manifest.requests || []).map((req) => req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID)
    expect(dispatchedIds).toContain(SOLO)
  })

  it('control: with no journal at all (never ran), the unit dispatches normally', { timeout: 45000 }, () => {
    setupSoloRunDir(runDir)
    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
  })
})

// ── Task 4 (fix A2, part 2) — serial gains the SAME typed-dependency gate parallel
// already had. Before this fix, runExecution's serial selection was a bare
// `candidates.find(...)` that never consulted `isUnblocked` at all — only the parallel
// batch path did. A requires_pass consumer whose producer already reached a TERMINAL
// non-pass status (so the producer itself is no longer offered for dispatch) exposes the
// gap cleanly: the old serial `.find()` would still hand out the consumer, because
// nothing in its predicate ever checked typed dependencies.
const REQUIRES_PASS_PRODUCER = 'scenario-06--Library-Report--authoring'
const REQUIRES_PASS_CONSUMER = 'scenario-06--Library-Report--consumption'

function requiresPassManifestFixture() {
  return {
    coverage_contract_version: 2,
    env_build_identity: ENV_BUILD,
    source_scenarios: [{ id: 'scenario-06', title: 'Requires-pass chain', priority: 'P1' }],
    execution_units: [
      { id: REQUIRES_PASS_PRODUCER, source_scenario_id: 'scenario-06', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: REQUIRES_PASS_CONSUMER, source_scenario_id: 'scenario-06', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [
      { check_id: 'chk-rp-producer-date', source_scenario_id: 'scenario-06', unit_id: REQUIRES_PASS_PRODUCER, dimension: 'metric-data-type', value: 'Date', fixture_name: FIXTURE_NAME, coverage_depth: 'master', status_kind: 'required' },
      { check_id: 'chk-rp-consumer-date', source_scenario_id: 'scenario-06', unit_id: REQUIRES_PASS_CONSUMER, dimension: 'metric-data-type', value: 'Date', fixture_name: FIXTURE_NAME, coverage_depth: 'secondary', status_kind: 'canary' },
    ],
    fixture_groups: [],
    dependencies: [{ from: REQUIRES_PASS_PRODUCER, to: REQUIRES_PASS_CONSUMER, type: 'requires_pass' }],
    expected_counts: { source_scenarios: 1, browser_units: 2, unsupported_units: 0, master_units: 1, secondary_units: 1, checks: 2 },
    warnings: [],
    content_hash: 'requires-pass-fixture-hash',
  }
}

function setupSerialParityRunDir(runDir) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://example.com', user: 'test', project: 'SERIAL-PARITY-1', headless: true,
  }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(requiresPassManifestFixture()))

  const base = defaultTask('SERIAL-PARITY-1')
  const task = {
    ...base,
    status: 'in_progress',
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      dependency_classification: { status: 'completed', started_at: null, completed_at: null },
      profile_collection: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      user_plan_approval: { status: 'completed', started_at: null, completed_at: null },
      object_creation: { status: 'completed', started_at: null, completed_at: null },
      execution: { status: 'in_progress', started_at: null, completed_at: null },
    },
    // The producer already ran and FAILED — a terminal status, so it stops offering
    // itself for dispatch, but requires_pass demands a full PASS, so the consumer's
    // dependency stays unmet regardless.
    scenarios: [
      { ...scenarioEntry(REQUIRES_PASS_PRODUCER, 'Requires-pass — authoring'), status: 'fail' },
      scenarioEntry(REQUIRES_PASS_CONSUMER, 'Requires-pass — consumption'),
    ],
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun('SERIAL-PARITY-1'), strategy_test_run_dir: '/tmp/no-strategy',
  }))
}

describe('runExecution (subprocess, temp dir) — serial refuses unit with unmet requires_pass dependency exactly like parallel (Task 4 fix A2)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'pari-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('parallel (default lanes) refuses to dispatch the consumer — established baseline', { timeout: 45000 }, () => {
    setupSerialParityRunDir(runDir)
    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)
    expect(r.stdout).not.toMatch(/SPAWN_MANIFEST/)
  })

  it('serial (QA_BROWSER_LANES=1) now refuses the SAME consumer — before this fix, serial\'s bare .find() ignored typed dependencies entirely and dispatched it', { timeout: 45000 }, () => {
    setupSerialParityRunDir(runDir)
    const r = spawnResilient(NODE, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, QA_BROWSER_LANES: '1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
    expect(r.stdout).not.toMatch(/SPAWN_MANIFEST/)
  })
})

describe('isUnitEligibleInRun (direct, temp dir) — the same composition runExecution wires live', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'elig-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('is false before any artifact_ready event, true after one with the matching fingerprint arrives', async () => {
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifestFixture()))
    const statusById = new Map([[PRODUCER, 'fail'], [CONSUMER, 'pending']])

    expect(await isUnitEligibleInRun(runDir, CONSUMER, statusById)).toBe(false)
    expect(await readEvents(runDir)).toHaveLength(0)

    const fingerprint = computeScratchFingerprint({
      unitId: PRODUCER, fixtureName: FIXTURE_NAME, envBuildIdentity: ENV_BUILD, contractVersion: 2,
    })
    await appendArtifactReadyEvent(runDir, {
      stage: 'execution', attempt: 1, unit_id: PRODUCER, scratch_fingerprint: fingerprint, timestamp: '2026-07-15T00:00:00.000Z',
    })

    expect(await isUnitEligibleInRun(runDir, CONSUMER, statusById)).toBe(true)
  })

  it('a v1 run (no manifest on disk) is always eligible — the v2 gate never engages', async () => {
    mkdirSync(runDir, { recursive: true })
    expect(await isUnitEligibleInRun(runDir, 'scenario-01', new Map())).toBe(true)
  })
})
