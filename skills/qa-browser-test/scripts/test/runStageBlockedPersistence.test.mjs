// Task 5 (fix A2, part 3): persist machine-readable blocked reasons before stage
// completion. When runExecution's selection finds nothing eligible while pending units
// remain, every persistable reason (DEPENDENCY_UNMET, SETUP_BLOCKED, RETRY_EXHAUSTED) is
// written into task.scenarios — and, for a v2 run with a canonical sharded progress
// store, into the owning unit's shard too — as a structured `{ code, detail }` object
// BEFORE the stage-completion event fires. TERMINAL_STATE (a done unit is not blocked)
// and FILTERED_OUT (request-level scoping, not run-level state — see the v0.15.47.2
// scoped-resume fallback) are never persisted. A scheduling-blocked unit is not terminal
// for scheduling: a later resume re-evaluates it fresh once its blocking condition may
// have cleared.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { initializeProgressStore } from '../lib/progress-tracking/progressStore.mjs'
import { persistBlockedReasons } from '../lib/coverage-contract/blockedReasons.mjs'
import { SCHEDULING_BLOCK_CODES, isSchedulingBlocked, statusForScheduling } from '../lib/coverage-contract/unitScheduling.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const NODE = process.execPath

function runExecutionStage(runDir, env = {}) {
  return spawnResilient(NODE, [RUNSTAGE, 'execution', runDir], {
    env: { ...process.env, ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
  })
}

function readTask(runDir) {
  return JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
}

function readEventsFile(runDir) {
  try {
    return readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  } catch {
    return []
  }
}

// Either dispatch shape (single-request serial, or lane-pinned parallel batch) carries
// the unit id one way or another — mirrors the helper runStageExecutionInterimEnd/
// runStageMatrixSelection tests already use.
function dispatchedScenarioId(manifest) {
  const req = manifest.requests?.[0]
  return req?.scenario_id ?? req?.dispatch?.env?.QA_BROWSER_UNIT_ID
}

function manifestFromStdout(stdout) {
  const match = (stdout || '').match(/SPAWN_MANIFEST:\s*(\S+)/)
  if (!match) return null
  return JSON.parse(readFileSync(match[1].trim(), 'utf8'))
}

// ── v1 (LEGACY_RESUME, depends_on) fixture — same shape runStageRetry.test.mjs's
// depends_on-parity fixture already establishes. No test_progress.md, so task.json's
// own scenarios[] (including `depends_on`) flow straight through to selection.
function setupDependsOnRunDir(dir, runId) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(dir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://example.com', user: 'test', project: runId, headless: true,
  }))
  writeFileSync(join(dir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))

  const base = defaultTask(runId)
  const task = {
    ...base,
    status: 'in_progress',
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      execution: { status: 'in_progress', started_at: null, completed_at: null },
    },
    scenarios: [
      { id: 'scenario-01', title: 'Producer', priority: 'P1', status: 'fail', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] },
      { id: 'scenario-02', title: 'Consumer', priority: 'P2', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [], depends_on: ['scenario-01'] },
    ],
  }
  writeFileSync(join(dir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/fake-st-run' }))
}

function setupSoloRunDir(dir, runId) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  writeFileSync(join(dir, 'context', 'qa_plan_input.md'), 'decoy')
  writeFileSync(join(dir, 'context', 'environment.json'), JSON.stringify({
    url: 'https://example.com', user: 'test', project: runId, headless: true,
  }))
  writeFileSync(join(dir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))

  const base = defaultTask(runId)
  const task = {
    ...base,
    status: 'in_progress',
    stages: {
      ...base.stages,
      init: { status: 'completed', started_at: null, completed_at: null },
      test_plan: { status: 'completed', started_at: null, completed_at: null },
      review: { status: 'completed', started_at: null, completed_at: null },
      execution: { status: 'in_progress', started_at: null, completed_at: null },
    },
    scenarios: [
      { id: 'scenario-01', title: 'Solo', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [] },
    ],
  }
  writeFileSync(join(dir, 'task.json'), JSON.stringify(task))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/fake-st-run' }))
}

function writeStartEvents(dir, scenarioId, count) {
  const events = Array.from({ length: count }, (_, i) => JSON.stringify({
    kind: 'scenario_start', stage: 'execution', attempt: i + 1, id: scenarioId, scenario_id: scenarioId,
    timestamp: new Date().toISOString(),
  }))
  writeFileSync(join(dir, 'events.jsonl'), events.join('\n') + '\n')
}

describe('runExecution — persist machine-readable blocked reasons (Task 5, fix A2 part 3)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'bloc-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  describe('DEPENDENCY_UNMET', () => {
    it('persists a structured status_reason on the blocked consumer, leaves the terminal producer alone, and still emits the stage-completion event', { timeout: 45000 }, () => {
      setupDependsOnRunDir(runDir, 'DEP-UNMET-1')
      const r = runExecutionStage(runDir)
      expect(r.status).toBe(0)
      expect(r.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

      const task = readTask(runDir)
      const consumer = task.scenarios.find((s) => s.id === 'scenario-02')
      expect(consumer.status).toBe('blocked')
      expect(consumer.status_reason).toEqual({
        code: 'DEPENDENCY_UNMET',
        detail: { from: 'scenario-01', to: 'scenario-02', type: 'requires_pass', producerStatus: 'fail' },
      })

      // TERMINAL_STATE (the producer itself, terminal-failed) is never persisted as
      // blocked — a done unit is not blocked, and keeps its own terminal status.
      const producer = task.scenarios.find((s) => s.id === 'scenario-01')
      expect(producer.status).toBe('fail')
      expect(producer.status_reason).toBeUndefined()

      // v1 has no per-unit progress machinery for this — task.json only.
      expect(() => readFileSync(join(runDir, 'test_progress.md'), 'utf8')).toThrow()

      // Stage completion event still fires (controller resolution #7: persist THEN complete).
      const events = readEventsFile(runDir)
      expect(events.find((e) => e.kind === 'end' && e.stage === 'execution')).toBeTruthy()
    })

    it('resume: once the producer passes, the previously-blocked consumer is re-evaluated eligible and dispatches, with its status_reason cleared', { timeout: 85000 }, () => {
      setupDependsOnRunDir(runDir, 'DEP-UNMET-RESUME')
      const first = runExecutionStage(runDir)
      expect(first.status).toBe(0)
      expect(first.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
      const blockedTask = readTask(runDir)
      expect(blockedTask.scenarios.find((s) => s.id === 'scenario-02').status_reason?.code).toBe('DEPENDENCY_UNMET')
      expect(blockedTask.stages.execution.status).toBe('completed')

      // Simulate the dependency resolving out of band — flip ONLY the producer's status.
      // The execution stage is left EXACTLY as round 1 completed it ('completed') — no
      // external reopen trigger is simulated anymore. Review finding #1:
      // runExecution's own completed-guard (hasReopenableBlockedUnit) now re-evaluates
      // the persisted DEPENDENCY_UNMET consumer against this current state itself and
      // reopens the stage as part of the real resume path — this IS the real path, not a
      // test-only stand-in for it.
      const resumedTask = {
        ...blockedTask,
        scenarios: blockedTask.scenarios.map((s) => (
          s.id === 'scenario-01' ? { ...s, status: 'pass', steps_pass: 1 } : s
        )),
      }
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(resumedTask))

      const second = runExecutionStage(runDir)
      expect(second.status).toBe(0)
      expect(second.stdout).toMatch(/SPAWN_MANIFEST/)
      const manifest = manifestFromStdout(second.stdout)
      expect(dispatchedScenarioId(manifest)).toBe('scenario-02')

      const dispatchedTask = readTask(runDir)
      expect(dispatchedTask.stages.execution.status).toBe('in_progress')
      const consumer = dispatchedTask.scenarios.find((s) => s.id === 'scenario-02')
      expect(consumer.status).toBe('pending')
      expect(consumer.status_reason).toBeUndefined()
    })

    it('idempotent: a still-unmet dependency does not reopen the stage on a later invocation', { timeout: 85000 }, () => {
      setupDependsOnRunDir(runDir, 'DEP-UNMET-NOOP')
      const first = runExecutionStage(runDir)
      expect(first.status).toBe(0)
      const blockedTask = readTask(runDir)
      expect(blockedTask.stages.execution.status).toBe('completed')
      expect(blockedTask.scenarios.find((s) => s.id === 'scenario-02').status_reason?.code).toBe('DEPENDENCY_UNMET')

      // The producer is STILL 'fail' — nothing cleared the block. A later invocation
      // (with no task.json edit at all) must hit hasReopenableBlockedUnit's own
      // no-candidates-eligible branch and return the state completely unchanged: no
      // reopen, no re-selection, no dispatch (controller contract: idempotent).
      const second = runExecutionStage(runDir)
      expect(second.status).toBe(0)
      expect(second.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

      const finalTask = readTask(runDir)
      expect(finalTask.stages.execution.status).toBe('completed')
      // task.json byte-stable at the level this suite's own precedent asserts
      // (runStageExecutionLegacyResume.test.mjs): the ambient pre-stage
      // reconcileFromDisk step rewrites task.json's formatting/updated_at on every
      // invocation regardless of this fix, so literal whole-file byte equality is not
      // the right assertion — scenarios + stage content equality is, and neither
      // changed.
      expect(finalTask.scenarios).toEqual(blockedTask.scenarios)
    })
  })

  describe('RETRY_EXHAUSTED', () => {
    it('persists a RETRY_EXHAUSTED status_reason and is NOT re-dispatched on a later resume (never reopens at all)', { timeout: 85000 }, () => {
      setupSoloRunDir(runDir, 'RETRY-EXH-1')
      writeStartEvents(runDir, 'scenario-01', 3)

      const first = runExecutionStage(runDir)
      expect(first.status).toBe(0)
      expect(first.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
      const blockedTask = readTask(runDir)
      const unit = blockedTask.scenarios.find((s) => s.id === 'scenario-01')
      expect(unit.status).toBe('blocked')
      expect(unit.status_reason).toEqual({ code: 'RETRY_EXHAUSTED', detail: { attempts: 3, cap: 3 } })
      expect(blockedTask.stages.execution.status).toBe('completed')

      // Resume: NO task.json edit at all — the execution stage is left exactly as round
      // 1 completed it. Controller resolution #5 (NEVER RETRY_EXHAUSTED): the
      // completed-guard's hasReopenableBlockedUnit filters RETRY_EXHAUSTED out of its
      // reopen candidates before it ever re-checks eligibility, so this never even
      // reaches real selection — a stronger proof of "never reopens" than the old
      // "reopens but the attempt cap re-blocks it" shape this test used to exercise.
      const second = runExecutionStage(runDir)
      expect(second.status).toBe(0)
      expect(second.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
      const stillBlockedTask = readTask(runDir)
      expect(stillBlockedTask.stages.execution.status).toBe('completed')
      const stillBlocked = stillBlockedTask.scenarios.find((s) => s.id === 'scenario-01')
      expect(stillBlocked.status).toBe('blocked')
      expect(stillBlocked.status_reason).toEqual({ code: 'RETRY_EXHAUSTED', detail: { attempts: 3, cap: 3 } })
    })
  })

  // Task 5 (checklist 2, fix A4): a v1 (LEGACY_RESUME) run with a scenario-level
  // `requires_object_components` declaration (the scenario's own parsed field — no frozen
  // manifest execution_units here, so resolveRequirements falls through to it) against a
  // PARTIAL object in objects_to_create.json. Mirrors the DEPENDENCY_UNMET resume tests
  // above: round 1 blocks with the structured reason, then a component-scoped retry (C2.6)
  // flips the named component to 'ready' out of band and round 2 must reopen and dispatch.
  describe('OBJECT_COMPONENT_NOT_READY', () => {
    function readyComponent(componentId, verifiedField) {
      return {
        component_id: componentId, verified_field: verifiedField, observed_value: 10000,
        verified_at: '2026-07-01T00:00:00Z', status: 'ready', evidence_ref: `objects/obj-A/${componentId}.png`,
      }
    }
    function failedComponent(componentId, verifiedField) {
      return {
        component_id: componentId, verified_field: verifiedField,
        verified_at: '2026-07-01T00:00:00Z', status: 'failed', evidence_ref: `objects/obj-A/${componentId}.png`,
      }
    }
    function writeObjectsManifest(dir, gridComponent) {
      writeFileSync(join(dir, 'objects_to_create.json'), JSON.stringify({
        standalone_files: [],
        strategy_objects: [{
          name: 'obj-A',
          status: 'partial',
          components: [readyComponent('toolbar', 'toolbar_rendered'), gridComponent],
        }],
      }))
    }

    function setupObjectGateRunDir(dir, runId) {
      mkdirSync(join(dir, 'context'), { recursive: true })
      writeFileSync(join(dir, 'context', 'qa_plan_input.md'), 'decoy')
      writeFileSync(join(dir, 'context', 'environment.json'), JSON.stringify({
        url: 'https://example.com', user: 'test', project: runId, headless: true,
      }))
      writeObjectsManifest(dir, failedComponent('grid', 'row_count'))

      const base = defaultTask(runId)
      const task = {
        ...base,
        status: 'in_progress',
        stages: {
          ...base.stages,
          init: { status: 'completed', started_at: null, completed_at: null },
          test_plan: { status: 'completed', started_at: null, completed_at: null },
          review: { status: 'completed', started_at: null, completed_at: null },
          execution: { status: 'in_progress', started_at: null, completed_at: null },
        },
        scenarios: [{
          id: 'scenario-01', title: 'Consumer', priority: 'P1', status: 'pending',
          steps_total: 1, steps_pass: 0, lessons_captured: 0, screenshots: [],
          requires_object_components: [{ object: 'obj-A', component_id: 'grid' }],
        }],
      }
      writeFileSync(join(dir, 'task.json'), JSON.stringify(task))
      writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/fake-st-run' }))
    }

    it('persists a structured status_reason naming the object/component/statuses, and still emits the stage-completion event', { timeout: 45000 }, () => {
      setupObjectGateRunDir(runDir, 'OBJ-GATE-1')
      const r = runExecutionStage(runDir)
      expect(r.status).toBe(0)
      expect(r.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

      const task = readTask(runDir)
      const consumer = task.scenarios.find((s) => s.id === 'scenario-01')
      expect(consumer.status).toBe('blocked')
      expect(consumer.status_reason).toEqual({
        code: 'OBJECT_COMPONENT_NOT_READY',
        detail: { object: 'obj-A', component_id: 'grid', component_status: 'failed', object_status: 'partial' },
      })

      const events = readEventsFile(runDir)
      expect(events.find((e) => e.kind === 'end' && e.stage === 'execution')).toBeTruthy()
    })

    it('resume: once the named component becomes ready (a component-scoped retry, C2.6), the previously-blocked consumer is re-evaluated eligible and dispatches, with its status_reason cleared', { timeout: 85000 }, () => {
      setupObjectGateRunDir(runDir, 'OBJ-GATE-RESUME')
      const first = runExecutionStage(runDir)
      expect(first.status).toBe(0)
      expect(first.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
      const blockedTask = readTask(runDir)
      expect(blockedTask.scenarios.find((s) => s.id === 'scenario-01').status_reason?.code).toBe('OBJECT_COMPONENT_NOT_READY')
      expect(blockedTask.stages.execution.status).toBe('completed')

      // Simulate the component-scoped retry resolving the grid component out of band —
      // flip ONLY that component's own record. The execution stage is left EXACTLY as
      // round 1 completed it ('completed') — hasReopenableBlockedUnit re-evaluates the
      // persisted OBJECT_COMPONENT_NOT_READY consumer against this current
      // objects_to_create.json content and reopens the stage itself, the real resume path.
      writeObjectsManifest(runDir, readyComponent('grid', 'row_count'))

      const second = runExecutionStage(runDir)
      expect(second.status).toBe(0)
      expect(second.stdout).toMatch(/SPAWN_MANIFEST/)
      const manifest = manifestFromStdout(second.stdout)
      expect(dispatchedScenarioId(manifest)).toBe('scenario-01')

      const dispatchedTask = readTask(runDir)
      expect(dispatchedTask.stages.execution.status).toBe('in_progress')
      const consumer = dispatchedTask.scenarios.find((s) => s.id === 'scenario-01')
      expect(consumer.status).toBe('pending')
      expect(consumer.status_reason).toBeUndefined()
    })

    it('idempotent: a still-failed named component does not reopen the stage on a later invocation', { timeout: 85000 }, () => {
      setupObjectGateRunDir(runDir, 'OBJ-GATE-NOOP')
      const first = runExecutionStage(runDir)
      expect(first.status).toBe(0)
      const blockedTask = readTask(runDir)
      expect(blockedTask.stages.execution.status).toBe('completed')
      expect(blockedTask.scenarios.find((s) => s.id === 'scenario-01').status_reason?.code).toBe('OBJECT_COMPONENT_NOT_READY')

      // grid is STILL 'failed' — nothing cleared the block.
      const second = runExecutionStage(runDir)
      expect(second.status).toBe(0)
      expect(second.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

      const finalTask = readTask(runDir)
      expect(finalTask.stages.execution.status).toBe('completed')
      expect(finalTask.scenarios).toEqual(blockedTask.scenarios)
    })
  })
})

// ── v2 (coverage-contract, sharded canonical progress store) ────────────────────────
const V2_PRODUCER = 'scenario-01--Library-Report--authoring'
const V2_CONSUMER = 'scenario-01--Library-Report--consumption'

function v2DependencyManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Requires-pass chain', priority: 'P1' }],
    execution_units: [
      { id: V2_PRODUCER, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: V2_CONSUMER, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [],
    dependencies: [{ from: V2_PRODUCER, to: V2_CONSUMER, type: 'requires_pass' }],
  }
}

async function setupV2Sharded(runDir, runId) {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v2DependencyManifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  await initializeProgressStore(runDir, {})

  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  // Only the producer is seeded — task.json's terminal status for it wins over the fresh
  // scaffold's Pending glyph (reconcileScenariosWithTask); the consumer is left for
  // materializeAndQuarantine to seed fresh as pending from the manifest.
  t.scenarios = [{ id: V2_PRODUCER, status: 'fail', steps_total: 1, steps_pass: 0 }]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
}

function readShardForUnit(runDir, unitId) {
  const manifest = JSON.parse(readFileSync(join(runDir, 'test_progress', 'manifest.json'), 'utf8'))
  const shardId = manifest.shards.find((s) => s.unit_ids.includes(unitId)).id
  return readFileSync(join(runDir, 'test_progress', 'shards', `${shardId}.md`), 'utf8')
}

describe('runExecution — v2 sharded progress store (Task 5, fix A2 part 3)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'v2-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('persists DEPENDENCY_UNMET into both task.json and the consumer unit\'s own shard, via the runtime-actor mutation path', { timeout: 45000 }, async () => {
    await setupV2Sharded(runDir, 'V2-DEP-UNMET-1')
    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)
    expect(r.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

    const task = readTask(runDir)
    const consumer = task.scenarios.find((s) => s.id === V2_CONSUMER)
    expect(consumer.status).toBe('blocked')
    expect(consumer.status_reason.code).toBe('DEPENDENCY_UNMET')
    expect(consumer.status_reason.detail).toMatchObject({ from: V2_PRODUCER, to: V2_CONSUMER, type: 'requires_pass' })

    const shard = readShardForUnit(runDir, V2_CONSUMER)
    expect(shard).toMatch(/\*\*Status:\*\* 🚫 Blocked/)
    expect(shard).toContain('"code":"DEPENDENCY_UNMET"')
  })

  it('SETUP_BLOCKED persists with the specific failing check named in status_reason', { timeout: 45000 }, async () => {
    await setupV2Sharded(runDir, 'V2-SETUP-BLOCKED-1')
    // Give the CONSUMER its own setup-blocking journal entry (independent of the
    // requires_pass edge — isolates setup-blocking from typed-dependency eligibility by
    // ALSO flipping the producer to 'pass' so the dependency edge itself is satisfied).
    const passedProducerTask = readTask(runDir)
    passedProducerTask.scenarios = passedProducerTask.scenarios.map((s) => (
      s.id === V2_PRODUCER ? { ...s, status: 'pass', steps_pass: 1 } : s
    ))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(passedProducerTask))

    mkdirSync(join(runDir, 'scenarios', V2_CONSUMER), { recursive: true })
    writeFileSync(join(runDir, 'scenarios', V2_CONSUMER, 'check_journal.json'), JSON.stringify([
      { kind: 'setup', check_id: 'setup-chk-1', status: 'fail' },
    ]))

    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)
    expect(r.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

    const task = readTask(runDir)
    const consumer = task.scenarios.find((s) => s.id === V2_CONSUMER)
    expect(consumer.status).toBe('blocked')
    expect(consumer.status_reason).toEqual({
      code: 'SETUP_BLOCKED',
      detail: { unitId: V2_CONSUMER, check_id: 'setup-chk-1', status: 'fail' },
    })
  })

  // ── Regression (executed re-review of 941dd735+b5c9cff5): the `hasProgress` branch's
  // `rebuiltScenarios` literal never carried `status_reason` forward, so a scheduling-
  // blocked unit (no result.json — nothing else re-derives the reason) lost its
  // DEPENDENCY_UNMET/SETUP_BLOCKED reason on every resume that goes through this branch
  // (any v2 run, sharded or monolith). Once dropped, `isSchedulingBlocked` no longer
  // recognized the unit, `statusForScheduling` reported the literal (terminal) 'blocked',
  // and the reopened round re-completed the stage dispatching nothing at all — a v2 run
  // could never redispatch a scheduling-blocked unit past round 1.
  it('resume: once the producer passes, the previously-blocked consumer is re-evaluated eligible and dispatches, with its status_reason cleared', { timeout: 85000 }, async () => {
    await setupV2Sharded(runDir, 'V2-DEP-UNMET-RESUME')
    const first = runExecutionStage(runDir)
    expect(first.status).toBe(0)
    expect(first.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
    const blockedTask = readTask(runDir)
    expect(blockedTask.scenarios.find((s) => s.id === V2_CONSUMER).status_reason?.code).toBe('DEPENDENCY_UNMET')
    expect(blockedTask.stages.execution.status).toBe('completed')

    // Flip ONLY the producer's status out of band — same technique as the v1 resume test
    // above. The execution stage is left EXACTLY as round 1 completed it ('completed');
    // the completed-guard's hasReopenableBlockedUnit is the thing that must reopen it.
    const resumedTask = {
      ...blockedTask,
      scenarios: blockedTask.scenarios.map((s) => (
        s.id === V2_PRODUCER ? { ...s, status: 'pass', steps_pass: 1 } : s
      )),
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(resumedTask))

    const second = runExecutionStage(runDir)
    expect(second.status).toBe(0)
    // THE bug: before the fix, the hasProgress rebuild drops status_reason, the consumer
    // reads back as plain terminal 'blocked', and nothing ever dispatches.
    expect(second.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifest = manifestFromStdout(second.stdout)
    expect(dispatchedScenarioId(manifest)).toBe(V2_CONSUMER)

    const dispatchedTask = readTask(runDir)
    expect(dispatchedTask.stages.execution.status).toBe('in_progress')
    const consumer = dispatchedTask.scenarios.find((s) => s.id === V2_CONSUMER)
    expect(consumer.status).toBe('pending')
    expect(consumer.status_reason).toBeUndefined()
  })

  it('three-round idempotence: a still-unmet dependency survives the hasProgress rebuild without dropping the reason or accumulating drift', { timeout: 125000 }, async () => {
    await setupV2Sharded(runDir, 'V2-DEP-UNMET-3ROUND')
    const first = runExecutionStage(runDir)
    expect(first.status).toBe(0)
    const round1Task = readTask(runDir)
    expect(round1Task.stages.execution.status).toBe('completed')
    const round1Consumer = round1Task.scenarios.find((s) => s.id === V2_CONSUMER)
    expect(round1Consumer.status_reason?.code).toBe('DEPENDENCY_UNMET')

    // Round 2: producer STILL 'fail' — no task.json edit at all. The reason must survive
    // the hasProgress rebuild (not be silently dropped), and the stage must re-complete
    // without dispatching anything.
    const second = runExecutionStage(runDir)
    expect(second.status).toBe(0)
    expect(second.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
    const round2Task = readTask(runDir)
    expect(round2Task.stages.execution.status).toBe('completed')
    const round2Consumer = round2Task.scenarios.find((s) => s.id === V2_CONSUMER)
    expect(round2Consumer.status).toBe('blocked')
    expect(round2Consumer.status_reason).toEqual(round1Consumer.status_reason)

    // Round 3: identical invocation again — no accumulation, content-stable task.json.
    const third = runExecutionStage(runDir)
    expect(third.status).toBe(0)
    expect(third.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
    const round3Task = readTask(runDir)
    expect(round3Task.stages.execution.status).toBe('completed')
    expect(round3Task.scenarios).toEqual(round2Task.scenarios)
  })
})

// ── v2 (coverage-contract, LEGACY monolith progress store — review finding #2) ─────
// A v2 run whose progress store is still the single-file `test_progress.md` monolith
// (the `coverage_contract_version: 2` marker present, but never migrated to the
// canonical test_progress/ directory) — readProgressOrNull reports `format: 'legacy'`
// for this shape, identically to a true v1 run; only the marker in the assembled text
// distinguishes it. Before this fix, persistBlockedReasons's `format === 'sharded'` gate
// silently skipped the progress write entirely for exactly this shape, leaving
// test_progress.md diverging from task.json forever. Fixture mirrors the proven-working
// v2-monolith shape progressReconcilerV2Monolith.test.mjs and
// runStageExecutionUsesTestProgress.test.mjs already drive through the full
// runExecution pipeline (unit anchors, Setup steps, coverage_execution_manifest.json).
const V2M_PRODUCER = 'scenario-01--Library-Report--authoring'
const V2M_CONSUMER = 'scenario-01--Library-Report--consumption'

function v2MonolithDependencyManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [{ id: 'scenario-01', title: 'Requires-pass chain', priority: 'P1' }],
    execution_units: [
      { id: V2M_PRODUCER, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: V2M_CONSUMER, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [],
    dependencies: [{ from: V2M_PRODUCER, to: V2M_CONSUMER, type: 'requires_pass' }],
  }
}

function v2MonolithUnit(id, title) {
  return `<!-- unit: ${id} -->
### ${id} — ${title}
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [ ] Open the fixture
2. [ ] Exercise the control

**Checks:**
(none)
`
}

function v2MonolithProgressDoc() {
  return `# Test Progress — V2-MONO-1

<!-- coverage_contract_version: 2 -->

## Status Summary
- Total: 2
- Completed: 0
- Failed: 0
- Blocked: 0
- Pending: 2

## Scenarios

${v2MonolithUnit(V2M_PRODUCER, 'Producer')}
${v2MonolithUnit(V2M_CONSUMER, 'Consumer')}
`
}

function setupV2Monolith(runDir, runId) {
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(v2MonolithDependencyManifest()))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  writeFileSync(join(runDir, 'test_progress.md'), v2MonolithProgressDoc())

  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  // Same seeding convention as setupV2Sharded above: only the producer is pre-seeded
  // 'fail' in task.json so its terminal status wins over the md scaffold's Pending glyph.
  t.scenarios = [{ id: V2M_PRODUCER, status: 'fail', steps_total: 1, steps_pass: 0 }]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
}

describe('runExecution — v2 LEGACY monolith progress store (review finding #2)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'v2mo-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('persists DEPENDENCY_UNMET into both task.json and the monolith test_progress.md in place, never migrating to the canonical store', { timeout: 45000 }, () => {
    setupV2Monolith(runDir, 'V2MONO-DEP-UNMET-1')
    const r = runExecutionStage(runDir)
    expect(r.status).toBe(0)
    expect(r.stdout || '').not.toMatch(/SPAWN_MANIFEST/)

    const task = readTask(runDir)
    const consumer = task.scenarios.find((s) => s.id === V2M_CONSUMER)
    expect(consumer.status).toBe('blocked')
    expect(consumer.status_reason.code).toBe('DEPENDENCY_UNMET')
    expect(consumer.status_reason.detail).toMatchObject({ from: V2M_PRODUCER, to: V2M_CONSUMER, type: 'requires_pass' })

    // Still a legacy monolith — this fix patches it in place, it never migrates the run
    // to the canonical test_progress/ directory (that remains an explicit, separate
    // migration step — mutateProgressUnit's own PROGRESS_MIGRATION_REQUIRED contract).
    expect(existsSync(join(runDir, 'test_progress'))).toBe(false)
    const md = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
    expect(md).toMatch(new RegExp(`${V2M_CONSUMER}[\\s\\S]*?\\*\\*Status:\\*\\* 🚫 Blocked`))
    expect(md).toContain('"code":"DEPENDENCY_UNMET"')
  })

  // Regression (executed re-review of 941dd735+b5c9cff5): same rebuiltScenarios drop as
  // the v2-sharded resume test above, but through the monolith `hasProgress` route —
  // a materially different code path (no `materializeAndQuarantine`/shard I/O; the
  // monolith's own reconcile + `progressMdWriter` patch). Both routes go through the SAME
  // `rebuiltScenarios` literal in `pipeline/executionStage.mjs`, so both were broken by the same line.
  it('resume: once the producer passes, the previously-blocked consumer dispatches, its status_reason clears, and test_progress.md\'s unit line updates (no stale Blocked divergence)', { timeout: 85000 }, () => {
    setupV2Monolith(runDir, 'V2MONO-DEP-UNMET-RESUME')
    const first = runExecutionStage(runDir)
    expect(first.status).toBe(0)
    expect(first.stdout || '').not.toMatch(/SPAWN_MANIFEST/)
    const blockedTask = readTask(runDir)
    expect(blockedTask.scenarios.find((s) => s.id === V2M_CONSUMER).status_reason?.code).toBe('DEPENDENCY_UNMET')
    expect(blockedTask.stages.execution.status).toBe('completed')
    const blockedMd = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
    expect(blockedMd).toMatch(new RegExp(`${V2M_CONSUMER}[\\s\\S]*?\\*\\*Status:\\*\\* 🚫 Blocked`))

    // Flip ONLY the producer's status out of band — execution stage left exactly as
    // round 1 completed it; hasReopenableBlockedUnit is the thing that must reopen it.
    const resumedTask = {
      ...blockedTask,
      scenarios: blockedTask.scenarios.map((s) => (
        s.id === V2M_PRODUCER ? { ...s, status: 'pass', steps_pass: 1 } : s
      )),
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(resumedTask))

    const second = runExecutionStage(runDir)
    expect(second.status).toBe(0)
    // THE bug: before the fix, the monolith hasProgress rebuild drops status_reason the
    // same way the sharded route does, so the consumer reads back as terminal 'blocked'
    // and nothing ever dispatches — test_progress.md diverges from task.json forever.
    expect(second.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifest = manifestFromStdout(second.stdout)
    expect(dispatchedScenarioId(manifest)).toBe(V2M_CONSUMER)

    const dispatchedTask = readTask(runDir)
    expect(dispatchedTask.stages.execution.status).toBe('in_progress')
    const consumer = dispatchedTask.scenarios.find((s) => s.id === V2M_CONSUMER)
    expect(consumer.status).toBe('pending')
    expect(consumer.status_reason).toBeUndefined()

    // test_progress.md's unit line must move off the stale 🚫 Blocked glyph too — this is
    // the "monolith md diverges again" symptom named in the bug report.
    const dispatchedMd = readFileSync(join(runDir, 'test_progress.md'), 'utf8')
    const consumerSection = dispatchedMd.slice(dispatchedMd.indexOf(`unit: ${V2M_CONSUMER}`))
    expect(consumerSection).not.toMatch(/\*\*Status:\*\* 🚫 Blocked/)
  })
})

// ── persistBlockedReasons — allowlist (controller resolution #1) ───────────────────
// Direct, I/O-free coverage of the allowlist itself: FILTERED_OUT can never reach disk
// through this function, however it ends up in a `blocked` map — documenting the
// exclusion by name rather than relying on today's happenstance that runExecution's own
// `evaluate` never passes `filters` to evaluateUnitEligibility (scenarioFilter narrows
// the candidate array upstream of selection instead, see pipeline/executionStage.mjs).
describe('persistBlockedReasons — allowlist (controller resolution #1)', () => {
  // Task 5 (checklist 2, fix A4) added OBJECT_COMPONENT_NOT_READY as a fourth re-entrant,
  // persistable code — same rationale as the other three: its blocking condition lives in
  // external state (an object's component verification) that can change between resumes.
  it('SCHEDULING_BLOCK_CODES names exactly the four re-entrant, persistable codes', () => {
    expect([...SCHEDULING_BLOCK_CODES].sort()).toEqual([
      'DEPENDENCY_UNMET', 'OBJECT_COMPONENT_NOT_READY', 'RETRY_EXHAUSTED', 'SETUP_BLOCKED',
    ])
  })

  it('never persists FILTERED_OUT — request-level scoping, not run-level state', async () => {
    const task = { scenarios: [{ id: 'scenario-09', status: 'pending' }] }
    const blocked = new Map([['scenario-09', { code: 'FILTERED_OUT', detail: { filter: 'scenario-01' } }]])
    const updated = await persistBlockedReasons({ task, runDir: '/nonexistent', blocked, coverageManifest: null })
    expect(updated.scenarios[0].status).toBe('pending')
    expect(updated.scenarios[0].status_reason).toBeUndefined()
  })

  it('never persists TERMINAL_STATE — a done unit is not blocked', async () => {
    const task = { scenarios: [{ id: 'scenario-10', status: 'pass' }] }
    const blocked = new Map([['scenario-10', { code: 'TERMINAL_STATE', detail: { status: 'pass' } }]])
    const updated = await persistBlockedReasons({ task, runDir: '/nonexistent', blocked, coverageManifest: null })
    expect(updated.scenarios[0].status).toBe('pass')
    expect(updated.scenarios[0].status_reason).toBeUndefined()
  })

  it('is a no-op (returns the same task) when nothing in the blocked map is persistable', async () => {
    const task = { scenarios: [{ id: 'scenario-11', status: 'pending' }] }
    const blocked = new Map([['scenario-11', { code: 'FILTERED_OUT', detail: {} }]])
    const updated = await persistBlockedReasons({ task, runDir: '/nonexistent', blocked, coverageManifest: null })
    expect(updated).toBe(task)
  })
})

// ── isSchedulingBlocked / statusForScheduling — re-entry primitives ─────────────────
describe('isSchedulingBlocked / statusForScheduling (controller resolution #4)', () => {
  it('is true only for a blocked status carrying a structured, re-entrant status_reason', () => {
    expect(isSchedulingBlocked({ status: 'blocked', status_reason: { code: 'DEPENDENCY_UNMET', detail: {} } })).toBe(true)
    expect(isSchedulingBlocked({ status: 'blocked', status_reason: { code: 'SETUP_BLOCKED', detail: {} } })).toBe(true)
    expect(isSchedulingBlocked({ status: 'blocked', status_reason: { code: 'RETRY_EXHAUSTED', detail: {} } })).toBe(true)
  })

  it('is false for a real dispatch-outcome blocked scenario (string reason, or no reason at all)', () => {
    expect(isSchedulingBlocked({ status: 'blocked', status_reason: 'missing status' })).toBe(false)
    expect(isSchedulingBlocked({ status: 'blocked' })).toBe(false)
  })

  it('is false for any non-blocked status, regardless of status_reason shape', () => {
    expect(isSchedulingBlocked({ status: 'pass' })).toBe(false)
    expect(isSchedulingBlocked({ status: 'pending' })).toBe(false)
  })

  it('statusForScheduling reports pending for a scheduling-blocked unit, and passes every other status through unchanged', () => {
    expect(statusForScheduling({ status: 'blocked', status_reason: { code: 'DEPENDENCY_UNMET', detail: {} } })).toBe('pending')
    expect(statusForScheduling({ status: 'blocked', status_reason: 'missing status' })).toBe('blocked')
    expect(statusForScheduling({ status: 'pass' })).toBe('pass')
    expect(statusForScheduling({ status: 'pending' })).toBe('pending')
  })
})

// ── Final report renders the structured reason verbatim (controller resolution #6) ──
describe('runStage — final_report — blocked units with a persisted structured reason (Task 5)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'fr-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function setupReadyForFinalReport(dir, runId) {
    const t = defaultTask(runId, '/plan.md', null, {})
    for (const k of Object.keys(t.stages)) t.stages[k].status = 'completed'
    t.stages.final_report.status = 'pending'
    t.scenarios = [
      { id: 'scenario-01', title: 'A', priority: 'P1', status: 'pass', steps_total: 2, steps_pass: 2 },
      // Blocked at stage-completion by THIS fix — a structured reason, no result.json.
      {
        id: 'scenario-02', title: 'B', priority: 'P2', status: 'blocked', steps_total: 1, steps_pass: 0,
        status_reason: { code: 'DEPENDENCY_UNMET', detail: { from: 'scenario-01', to: 'scenario-02', type: 'requires_pass', producerStatus: 'pass' } },
      },
      // A genuinely absent result with NO persisted reason — keeps today's synthesis.
      { id: 'scenario-03', title: 'C', priority: 'P3', status: 'pending', steps_total: 1, steps_pass: 0 },
    ]
    writeFileSync(join(dir, 'task.json'), JSON.stringify(t))
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/runs/strategy/test-1' }))
    mkdirSync(join(dir, 'context'), { recursive: true })
    writeFileSync(join(dir, 'context', 'environment.json'), JSON.stringify({ envs: {}, project: runId, headless: true }))
    writeFileSync(join(dir, 'lessons_learned.md'), '# lessons')
    mkdirSync(join(dir, 'scenarios', 'scenario-01'), { recursive: true })
    writeFileSync(join(dir, 'scenarios', 'scenario-01', 'result.json'),
      JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 2, steps_pass: 2 }))
  }

  function readFinalReportPrompt(dir) {
    const manifestPath = join(dir, 'spawn_manifest_final_report.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    return manifest.requests[0]?.dispatch?.args?.task ?? ''
  }

  it('renders scenario-02\'s structured status_reason verbatim, and keeps the generic synthesis for scenario-03 (no persisted reason)', { timeout: 45000 }, () => {
    setupReadyForFinalReport(runDir, 'FR-BLOCKED-1')
    const r = spawnResilient(NODE, [RUNSTAGE, 'final_report', runDir], {
      env: { ...process.env, RUN_ID: 'FR-BLOCKED-1' }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.status).toBe(0)
    const prompt = readFinalReportPrompt(runDir)

    expect(prompt).toMatch(/Total:\s*3/)
    expect(prompt).toMatch(/Pass:\s*1/)
    expect(prompt).toMatch(/Blocked:\s*2/)

    // scenario-02: verbatim structured reason, NOT the generic synthesis text.
    expect(prompt).toContain('scenario-02')
    expect(prompt).toContain('"code":"DEPENDENCY_UNMET"')

    // scenario-03: still the pre-existing generic synthesis (no reason was ever persisted).
    expect(prompt).toContain('scenario-03')
    expect(prompt.toLowerCase()).toContain('no result.json')
  })
})
