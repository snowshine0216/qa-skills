// Phase 2a (BCIN-8194) — a legitimately gate-failing v3 run must be able to finish honestly.
//
// BCIN-8194 ended with irreducible P0/P1 fixture blocks, so `p0p1FixtureBlockRate > 0` no
// matter how good the propagation predicate gets. runStage threw on `!completion.gates.ok`
// BEFORE finishStageWithEvent, so the execution stage never recorded a terminal `end`
// event — that missing `end` event is the whole of improvement item 4, and it is a SYMPTOM
// of this gate, not its own bug.
//
// The fixture below used to be an `Android-Subscription` master carrying `route: browser` —
// a faithful copy of that run, and of the defect underneath it. It is now a Library master
// blocked on the run's OTHER irreducible gap, the `USR_NoEmailPriv` persona that exists in
// the object inventory but was never wired into the run's credential pool. The Android
// shape is deliberately gone: since the route is derived from the master surface
// (qa-plan-orchestrator's executionRouteInference.mjs), a mobile master is `route: mobile`,
// freezes `manual_required`, and is closed by a manual gate — never by a fixture-block
// waiver. The contract schema now rejects the old shape outright, so keeping it here would
// only assert that a plan nobody can emit still fails validation.
//
// These are real subprocess tests over the same enforce harness enforceDispatchGate uses.
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

// Budgets below are RUNTIME-MEASURED, not read off the source: an instrumented
// full-suite run recorded the spawns each test actually makes, which is the only
// way to count children reached through a helper or inside a loop. Each is
// sum(spawns x MAX_ATTEMPTS x that spawn's timeout) — the rule
// test-support/spawnResilient.mjs states and lib/spawnTimeoutBudget.mjs enforces
// only where it can see, which is `it()` bodies with lexical spawns (its limit #1).
//
// Comments go ABOVE each declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
// 3 spawn(s) x MAX_ATTEMPTS x their timeout
const THREE_SPAWN_BUDGET_MS = 120000
// 4 spawn(s) x MAX_ATTEMPTS x their timeout
const FOUR_SPAWN_BUDGET_MS = 160000
// 6 spawn(s) x MAX_ATTEMPTS x their timeout
const SIX_SPAWN_BUDGET_MS = 240000

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE_PATH = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')
const NODE = process.execPath

const PLAN_TEXT = '# BCIN-8194 — QA Plan (final)\n\nNo Iterates: members — v3 comes from the sidecar.\n'
const PLAN_SHA = createHash('sha256').update(PLAN_TEXT).digest('hex')
const UNIT_ID = 'campaign_00000001:master'

// One P0 campaign on Library-Subscription whose required persona was never provisioned —
// the real BCIN-8194 shape that cannot pass: browser-reachable, correctly routed, and still
// terminally blocked on `fixture` because the account it needs does not exist in the pool.
function contractFixture() {
  return {
    execution_contract_schema_version: 1, browser_coverage_contract_version: 3,
    feature_id: 'BCIN-8194', plan_sha256: PLAN_SHA,
    knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
    campaigns: [{
      id: 'campaign_00000001', display_id: 'CMP-1', priority: 'P0',
      risk_refs: [], fixture: 'DSH_SnapshotCapable', fixture_binding: 'bound', setup_ref: null,
      route: 'browser', status: 'pending', scenario_titles: ['Subscription snapshot without email privilege'],
      required_initial_state: [], state_mutations: [],
      reset_strategy: { kind: 'none', evidence_ref: null },
      idempotent: true, depends_on: [], must_run_in_order: false,
      master: {
        surface: 'Library-Subscription', mode: 'consumption',
        selection_reason: 'evidence-named surface', rejected_coordinates: [],
      },
      canaries: [],
      checks: [{
        id: 'check_00000001', display_id: 'CHK-1', action_kind: 'ui', oracle_kind: 'state',
        action: 'open the subscription as USR_NoEmailPriv', oracle: 'snapshot renders',
        values: [{ dimension: 'format', executed: 'PDF', claims: ['PDF'] }],
      }],
    }],
  }
}

function seedRunDir(runId) {
  const runDir = mkdtempSync(join(tmpdir(), 'runstage-gate-waiver-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_TEXT)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: runId, envs: {} }))
  writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contractFixture()))

  const baseTask = defaultTask(runId, '', null, {})
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    ...baseTask,
    status: 'in_progress',
    stages: { ...baseTask.stages, init: { status: 'completed', started_at: null, completed_at: null } },
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    ...defaultRun(runId), strategy_test_run_dir: seedStrategyRun(runDir),
  }))
  return runDir
}

// A real, active strategy-test run dir — the stage boundary verifies it exists and is
// active (Phase 1c), so a fake path would fail for the wrong reason.
function seedStrategyRun(runDir) {
  const stDir = join(runDir, '.strategy-test-run')
  mkdirSync(stDir, { recursive: true })
  writeFileSync(join(stDir, 'run_state.json'), JSON.stringify({
    run_id: 'gate-waiver', status: 'active', finalize_checkpoint: {},
  }))
  return stDir
}

function runStage(runDir, stage, extraArgs = []) {
  return spawnResilient(NODE, [RUNSTAGE_PATH, stage, runDir, ...extraArgs], {
    env: { ...process.env, QA_EXECUTION_CONTRACT_MODE: 'enforce' },
    encoding: 'utf8', timeout: 20000,
  })
}

// Drive the run to the point where its only unit is terminally fixture-blocked.
function driveToGateFailure(runDir) {
  expect(runStage(runDir, 'test_plan').status).toBe(0)
  const dispatch = runStage(runDir, 'execution')
  expect(dispatch.status, dispatch.stderr).toBe(0)

  const unitDir = join(runDir, 'scenarios', UNIT_ID)
  mkdirSync(unitDir, { recursive: true })
  writeFileSync(join(unitDir, 'result.json'), JSON.stringify({
    scenario_id: UNIT_ID, status: 'blocked', failure_kind: 'fixture',
    evidence: { observed: 'USR_NoEmailPriv is not in this run credential pool' },
  }))
}

const executionEndEvents = (runDir) => readFileSync(join(runDir, 'events.jsonl'), 'utf8')
  .split('\n').filter(Boolean).map((line) => JSON.parse(line))
  .filter((e) => e.kind === 'end' && e.stage === 'execution')

describe('runStage execution — run-accounting gate waiver (Phase 2a)', () => {
  it('without a waiver: the P0/P1 fixture-block gate still fails the run, as today', { timeout: THREE_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRunDir('CC-GATE-NO-WAIVER')
    try {
      driveToGateFailure(runDir)
      const gated = runStage(runDir, 'execution')
      expect(gated.status).not.toBe(0)
      expect(gated.stderr).toMatch(/run-accounting gates failed/)
      expect(gated.stderr).toMatch(/P0\/P1 fixture-block rate/)

      // Item 4's symptom: the stage never reaches finishStageWithEvent, so there is no
      // terminal `end` event for execution.
      expect(executionEndEvents(runDir)).toHaveLength(0)
      expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).stages.execution.status)
        .not.toBe('completed')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('waive-gate refuses an unknown gate name and writes nothing', { timeout: 40000 }, () => {
    const runDir = seedRunDir('CC-GATE-UNKNOWN')
    try {
      const bad = runStage(runDir, 'waive-gate', [
        '--gate', 'p0p1_fixture_blocks', '--reason', 'typo', '--approved-by', 'qa-lead',
      ])
      expect(bad.status).not.toBe(0)
      expect(bad.stderr).toMatch(/unknown gate/i)
      expect(existsSync(join(runDir, 'coverage_v3_gate_waiver.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('waive-gate requires both --reason and --approved-by', { timeout: 80000 }, () => {
    const runDir = seedRunDir('CC-GATE-UNATTRIBUTED')
    try {
      const noReason = runStage(runDir, 'waive-gate', ['--gate', 'p0p1_fixture_block', '--approved-by', 'qa-lead'])
      expect(noReason.status).not.toBe(0)
      expect(noReason.stderr).toMatch(/reason/i)

      const noApprover = runStage(runDir, 'waive-gate', ['--gate', 'p0p1_fixture_block', '--reason', 'r'])
      expect(noApprover.status).not.toBe(0)
      expect(noApprover.stderr).toMatch(/approved.by/i)
      expect(existsSync(join(runDir, 'coverage_v3_gate_waiver.json'))).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('with a waiver: the run completes, the waiver is recorded in metrics, and execution gets its terminal end event', { timeout: SIX_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRunDir('CC-GATE-WAIVED')
    try {
      driveToGateFailure(runDir)
      expect(runStage(runDir, 'execution').status).not.toBe(0)

      // This one-unit fixture violates BOTH fixture-block gates (its only unit is blocked,
      // so the total rate is 100% too). Waiving both is the honest fixture and doubles as
      // proof that a waiver document accumulates more than one gate.
      const reason = 'USR_NoEmailPriv was never provisioned on tec-l-1183620; persona provisioning is a separate investment'
      for (const gate of ['p0p1_fixture_block', 'total_fixture_block']) {
        const waived = runStage(runDir, 'waive-gate', [
          '--gate', gate, '--reason', reason, '--approved-by', 'qa-lead',
        ])
        expect(waived.status, waived.stderr).toBe(0)
      }

      const waiverDoc = JSON.parse(readFileSync(join(runDir, 'coverage_v3_gate_waiver.json'), 'utf8'))
      expect(waiverDoc.waivers.map((w) => w.gate).sort()).toEqual(['p0p1_fixture_block', 'total_fixture_block'])
      expect(waiverDoc.waivers[0]).toMatchObject({ gate: 'p0p1_fixture_block', approved_by: 'qa-lead' })

      const completed = runStage(runDir, 'execution')
      expect(completed.status, completed.stderr).toBe(0)

      const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
      expect(task.stages.execution.status).toBe('completed')

      // The waived gate is loud in the metrics artifact, never silent.
      const metrics = JSON.parse(readFileSync(join(runDir, 'coverage_v3_metrics.json'), 'utf8'))
      expect(metrics.gate_waivers.map((w) => w.gate).sort())
        .toEqual(['p0p1_fixture_block', 'total_fixture_block'])
      expect(metrics.gate_waivers[0]).toMatchObject({ approved_by: 'qa-lead' })
      expect(metrics.gate_waivers[0].reason).toMatch(/USR_NoEmailPriv/)
      // The underlying metric is still reported truthfully — a waiver excuses a gate, it
      // never rewrites the number.
      expect(metrics.p0p1FixtureBlockRate).toBeGreaterThan(0)

      // Item 4's proof: the terminal `end` event for execution now exists.
      expect(executionEndEvents(runDir)).toHaveLength(1)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('a waiver for one gate never suppresses a different failing gate', { timeout: FOUR_SPAWN_BUDGET_MS }, () => {
    const runDir = seedRunDir('CC-GATE-PARTIAL')
    try {
      driveToGateFailure(runDir)
      const waived = runStage(runDir, 'waive-gate', [
        '--gate', 'total_fixture_block', '--reason', 'wrong gate on purpose', '--approved-by', 'qa-lead',
      ])
      expect(waived.status, waived.stderr).toBe(0)

      const gated = runStage(runDir, 'execution')
      expect(gated.status).not.toBe(0)
      expect(gated.stderr).toMatch(/P0\/P1 fixture-block rate/)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
