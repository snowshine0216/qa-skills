import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'

// Budgets below are RUNTIME-MEASURED, not read off the source: an instrumented
// full-suite run recorded the spawns each test actually makes, which is the only
// way to count children reached through a helper or inside a loop. Each is
// sum(spawns x MAX_ATTEMPTS x that spawn's timeout) + SETUP_HEADROOM_MS — the rule
// test-support/spawnResilient.mjs states and lib/spawnTimeoutBudget.mjs enforces,
// now including spawns reached through a helper and repeated by a loop.
//
// 3 spawn(s) x MAX_ATTEMPTS x their timeout + SETUP_HEADROOM_MS
const THREE_SPAWN_BUDGET_MS = 125000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

function setupExecutionRun(runDir, runId = 'EX-1') {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  const run = { ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'),
    'Title\n- Cat\n        - Sub\n            - Scenario A <P1>\n                - Step one\n')
  writeFileSync(join(runDir, 'test_progress.md'),
    `# Test Progress — ${runId}\n\n## Scenarios\n\n### scenario-01 — Scenario A (P1)\n**Status:** ⏳ Pending\n**Steps:**\n1. [ ] Step one\n\n**Expected:** Pass.\n**Notes:** none\n`)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
}

describe('runExecution — D3 events', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'd3-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function writeScenarioResult(runDir, scenarioId, body, outputPath = join(runDir, 'scenarios', scenarioId, 'result.json')) {
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, JSON.stringify(body))
  }

  // #374: manifest emission no longer writes scenario_start (attempts are charged at
  // dispatch), so the emitted manifest — not events.jsonl — is what tells us which scenario
  // was selected. Every request carries the unit id in its env block on both the serial and
  // parallel paths.
  function emittedDispatch(stdout) {
    const manifestPath = stdout.match(/SPAWN_MANIFEST:\s*(\S+)/)[1]
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const request = manifest.requests[0]
    return {
      manifestPath,
      scenarioId: request.dispatch.env.QA_BROWSER_UNIT_ID,
      outputPath: request.dispatch.args.output_file,
    }
  }

  function dispatchedScenarioId(stdout) { return emittedDispatch(stdout).scenarioId }

  function markDispatched(runDir, scenarioId, manifestPath, attempt = 1) {
    return spawnResilient(process.execPath, [
      RUNSTAGE, 'mark-scenario-dispatched', runDir, scenarioId,
      '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath,
      '--attempt', String(attempt),
    ], { env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  }

  it('emits scenario_start on dispatch (not on emission), scenario_end when consuming the result', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
    setupExecutionRun(runDir)
    // First call: emit the manifest for scenario-01
    const r1 = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r1.stdout).toMatch(/SPAWN_MANIFEST/)
    const dispatch = emittedDispatch(r1.stdout)
    const { scenarioId } = dispatch
    expect(scenarioId).toBeTruthy()

    // Emission alone charges nothing — the attempt is booked by mark-scenario-dispatched.
    let events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    expect(events.find(e => e.kind === 'scenario_start')).toBeUndefined()

    expect(markDispatched(runDir, scenarioId, dispatch.manifestPath).status).toBe(0)
    events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const startEv = events.find(e => e.kind === 'scenario_start')
    expect(startEv).toBeTruthy()
    expect(startEv.scenario_id).toBe(scenarioId)
    expect(startEv.id).toBe(scenarioId)

    // Provide a scenario result (per-unit container) and re-resume — scenario_end should fire
    writeScenarioResult(
      runDir, scenarioId,
      { scenario_id: scenarioId, status: 'pass', steps_total: 1, steps_pass: 1 },
      dispatch.outputPath,
    )
    spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const endEv = events.find(e => e.kind === 'scenario_end' && e.scenario_id === scenarioId)
    expect(endEv).toBeTruthy()
    expect(endEv.status).toBe('pass')
  })

  // D2: runExecution must NOT default a missing result.status to 'pass'.
  it('D2: scenario result.json with no status resolves to blocked (not pass) in event + progress', { timeout: 85000 }, () => {
    setupExecutionRun(runDir)
    const r1 = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r1.stdout).toMatch(/SPAWN_MANIFEST/)
    const scenarioId = dispatchedScenarioId(r1.stdout)

    // result.json with NO status field — the pass-bias bug would mark this 'pass'.
    writeScenarioResult(runDir, scenarioId, { scenario_id: scenarioId, steps_total: 1, steps_pass: 0 })
    spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })

    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const endEv = events.find(e => e.kind === 'scenario_end' && e.scenario_id === scenarioId)
    expect(endEv.status).toBe('blocked')

    // task.json scenario status must be blocked, not pass
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.scenarios.find(s => s.id === scenarioId).status).toBe('blocked')

    // test_progress.md (written exclusively by runExecution) must show blocked, not pass.
    const progress = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
    expect(progress).toMatch(/BLOCKED/i)
    expect(progress).not.toMatch(/✅\s*Pass/)
  })

  // D2: an off-enum result.status (e.g. 'error') must resolve to blocked, not pass through.
  it('D2: off-enum result.status=error resolves to blocked', { timeout: 85000 }, () => {
    setupExecutionRun(runDir)
    const r1 = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    const scenarioId = dispatchedScenarioId(r1.stdout)
    writeScenarioResult(runDir, scenarioId, { scenario_id: scenarioId, status: 'error', steps_total: 1, steps_pass: 0 })
    spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const endEv = events.find(e => e.kind === 'scenario_end' && e.scenario_id === scenarioId)
    expect(endEv.status).toBe('blocked')
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.scenarios.find(s => s.id === scenarioId).status).toBe('blocked')
  })

  it('emits a progress event on each resume that has at least one completed scenario', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
    setupExecutionRun(runDir)
    const r1 = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    const dispatch = emittedDispatch(r1.stdout)
    const { scenarioId } = dispatch
    expect(scenarioId).toBeTruthy()
    // resume_count counts REAL dispatches (#374), so the orchestrator's mark step must run —
    // a run that only rebuilt manifests genuinely has resumed zero times.
    expect(markDispatched(runDir, scenarioId, dispatch.manifestPath).status).toBe(0)
    writeScenarioResult(
      runDir, scenarioId,
      { scenario_id: scenarioId, status: 'pass', steps_total: 1, steps_pass: 1 },
      dispatch.outputPath,
    )
    spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map(l => JSON.parse(l))
    const progressEvents = events.filter(e => e.kind === 'progress')
    expect(progressEvents.length).toBeGreaterThanOrEqual(1)
    expect(progressEvents[0].id).toBeTruthy()
    expect(progressEvents[0].resume_count).toBeGreaterThanOrEqual(1)
  })

  // Task 5 (fix A2, part 3): the interim-end completion path (selected.length === 0
  // while a pending unit remains) must persist a machine-readable reason into
  // task.json AND still emit the stage's 'end' event — this file's own real
  // test_progress.md (hasProgress=true) drives the FULL reconcile + rebuilt-scenarios
  // path, which is a materially different route through runExecution than the
  // LEGACY_RESUME_NO_TEST_PROGRESS fixtures runStageBlockedPersistence.test.mjs covers.
  it('D3 + Task 5: a retry-exhausted only-scenario persists RETRY_EXHAUSTED into task.json and still emits the execution end event', { timeout: 45000 }, () => {
    setupExecutionRun(runDir)
    // 3 prior real dispatches, no result ever produced — exhausts MAX_SPAWN_ATTEMPTS.
    const startEvents = [1, 2, 3].map((attempt) => JSON.stringify({
      kind: 'scenario_start', stage: 'execution', attempt, id: 'scenario-01', scenario_id: 'scenario-01',
      timestamp: new Date().toISOString(),
    }))
    writeFileSync(join(runDir, 'events.jsonl'), startEvents.join('\n') + '\n')

    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'EX-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
    expect(r.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const unit = task.scenarios.find((s) => s.id === 'scenario-01')
    expect(unit.status).toBe('blocked')
    expect(unit.status_reason).toEqual({ code: 'RETRY_EXHAUSTED', detail: { attempts: 3, cap: 3 } })

    // Stage completion event still fires (controller resolution #7: persist THEN complete).
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .trim().split('\n').map((l) => JSON.parse(l))
    expect(events.find((e) => e.kind === 'end' && e.stage === 'execution')).toBeTruthy()
    expect(task.stages.execution.status).toBe('completed')
  })
})
