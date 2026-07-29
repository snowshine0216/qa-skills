// Characterization: the guard order inside
// coverage-contract/v3ExecutionDispatch.mjs's runV3Execution.
//
// Written BEFORE that function was decomposed and confirmed green against the
// pre-decomposition 59-line function, so it is evidence about behavior rather than a
// description of the post-split shape.
//
// runV3Execution had NO test file of its own, and five of its six failure paths were
// asserted nowhere in the repo — only "run-accounting gates failed" was, by
// pipeline/gateWaiverStage.test.mjs. Each throw here is an operator-facing diagnosis of
// a stuck run, so the message IS the feature; an unasserted one can be reworded or lost
// without anything noticing.
//
// In-process rather than subprocess: the sibling v3 suites drive whole runs through
// runStage.mjs, which cannot distinguish "this guard fired" from "an earlier stage step
// made it unreachable".
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { buildV3Manifest } from '../../lib/coverage-contract/executionContractV3.mjs'
import { V3_JOURNAL_FILENAME } from '../../lib/coverage-contract/v3ExecutionRuntime.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const PLAN_TEXT = '# v3 ordering fixture\n'
const UNIT_ID = 'campaign_00000001:master'

const contract = () => ({
  execution_contract_schema_version: 1, browser_coverage_contract_version: 3,
  feature_id: 'BCIN-ORD', plan_sha256: createHash('sha256').update(PLAN_TEXT).digest('hex'),
  knowledge_feedback: [], manual_gates: [], deferred_coverage: [], id_migrations: [],
  campaigns: [{
    id: 'campaign_00000001', display_id: 'CMP-1', priority: 'P0',
    risk_refs: [], fixture: 'FX', fixture_binding: 'bound', setup_ref: null,
    route: 'browser', status: 'pending', scenario_titles: ['Sample'],
    required_initial_state: [], state_mutations: [],
    reset_strategy: { kind: 'none', evidence_ref: null },
    idempotent: true, depends_on: [], must_run_in_order: false,
    master: { surface: 'Library-Report', mode: 'authoring', selection_reason: 'sole candidate', rejected_coordinates: [] },
    canaries: [],
    checks: [{
      id: 'check_00000001', display_id: 'CHK-1', action_kind: 'ui', oracle_kind: 'state',
      action: 'do the thing', oracle: 'it happened', values: [],
    }],
  }],
})

let runDir
let manifest

beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'v3exec-order-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'ORD', envs: {} }))
  manifest = buildV3Manifest(contract())
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

/** State shaped as executionStage.mjs hands it over, with the v3 units projected in. */
function makeState() {
  const base = defaultTask('ORD', '', null, {})
  const task = {
    ...base,
    scenarios: manifest.execution_units.map((u) => ({
      id: u.unit_id, title: u.display_id, priority: u.priority, status: u.initial_status,
      testable: true, steps: [], depends_on: [],
      v3: { campaign_id: u.campaign_id, role: u.role, canary_kind: u.canary_kind, surface: u.surface, mode: u.mode, fixture: u.fixture, check_ids: [...u.check_ids] },
    })),
  }
  const taskPath = join(runDir, 'task.json')
  const runPath = join(runDir, 'run.json')
  // strategy_test_run_dir is deliberately absent: every case below throws before the
  // stage-boundary binding check, so a real one would only hide which guard fired.
  const run = defaultRun('ORD')
  writeFileSync(taskPath, JSON.stringify(task))
  writeFileSync(runPath, JSON.stringify(run))
  return { taskPath, runPath, task, run }
}

const writeJournal = (doc) => writeFileSync(join(runDir, V3_JOURNAL_FILENAME), JSON.stringify(doc))

const seedScenarioStarts = (count, id = UNIT_ID) => {
  for (let i = 0; i < count; i += 1) {
    appendFileSync(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', scenario_id: id, timestamp: '2026-01-01T00:00:00Z',
    })}\n`)
  }
}

describe('runV3Execution — guard order (characterization)', () => {
  // V1: the paused guard fires AFTER the stage has been opened (beginStageWithEvent) but
  // before any scheduling. A paused journal is an auth/environment/build-health stop, and
  // the run must say so rather than reporting "nothing runnable".
  it('V1: a paused journal throws the paused diagnosis, not a scheduling one', async () => {
    writeJournal({ events: [], paused: true })

    await expect(runV3Execution(makeState(), { runDir }, manifest))
      .rejects.toThrow(/paused by an auth\/environment\/build-health failure/)
  })

  // V2: at the retry cap the run stops with the UNIT NAMED. The message carries the id
  // and the attempt count because the operator's next step is to look at that unit's
  // artifacts — a bare "retry cap reached" would not be actionable.
  it('V2: the retry cap names the exhausted unit and the attempt count', async () => {
    writeJournal({ events: [], paused: false })
    seedScenarioStarts(MAX_SPAWN_ATTEMPTS)

    await expect(runV3Execution(makeState(), { runDir }, manifest))
      .rejects.toThrow(new RegExp(`unit "${UNIT_ID}" produced no terminal result after ${MAX_SPAWN_ATTEMPTS} spawn attempts`))
  })

  // V3: the retry cap is `>=`. One attempt below it the unit is still runnable, so the
  // run reaches dispatch instead — which here surfaces as the strategy-test binding
  // check, proving the cap did NOT fire rather than merely that some error occurred.
  it('V3: one below the cap the unit is still runnable and the run reaches dispatch', async () => {
    writeJournal({ events: [], paused: false })
    seedScenarioStarts(MAX_SPAWN_ATTEMPTS - 1)

    const error = await runV3Execution(makeState(), { runDir }, manifest).then(() => null, (e) => e)

    expect(error?.message ?? '').not.toMatch(/retry cap reached/)
  })

  // V4: opts.scenarioFilter narrows what counts as runnable. A filter that excludes the
  // only unit leaves nothing runnable AND nothing exhausted, so the run falls through to
  // the completion guards rather than dispatching.
  it('V4: a scenarioFilter excluding every unit falls through to the completion guards', async () => {
    writeJournal({ events: [], paused: false })

    await expect(runV3Execution(makeState(), { runDir, scenarioFilter: ['no-such-unit'] }, manifest))
      .rejects.toThrow(/non-terminal units but none are runnable|manual_required|run-accounting gates failed/)
  })

  // V5: the filter is an INCLUDE list, so naming the unit keeps it runnable — the mirror
  // of V4, without which V4 would pass even if the filter were ignored entirely.
  it('V5: a scenarioFilter naming the unit keeps it runnable', async () => {
    writeJournal({ events: [], paused: false })

    const error = await runV3Execution(makeState(), { runDir, scenarioFilter: [UNIT_ID] }, manifest)
      .then(() => null, (e) => e)

    expect(error?.message ?? '').not.toMatch(/none are runnable/)
  })

  // V6 (#472): a unit mid-flight in its subagent is not a stuck run. Before this the stage
  // THREW here, and trace.jsonl recorded a `lifecycle: "fail"` for what the orchestrator
  // then resolved by simply re-entering 89 seconds later.
  it('V6: a running unit returns a benign wait instead of throwing', async () => {
    writeJournal({
      events: [{ unit_id: UNIT_ID, status: 'running', reason: null, attempt: 1, evidence: null, ts: '2026-01-01T00:00:00Z' }],
      paused: false,
    })

    const result = await runV3Execution(makeState(), { runDir }, manifest)

    // The stage is left OPEN (never finished), which is what makes the orchestrator
    // re-enter — the same recovery as before, minus the false failure.
    expect(result.task.stages?.execution?.status).not.toBe('complete')
  })

  // V7: the deadlock diagnosis survives, and now NAMES the stuck units. V6 and V7 are the
  // two halves of the split; without V7, V6 could pass by swallowing real deadlocks too.
  it('V7: outstanding work with nothing in flight still throws, naming the stuck units', async () => {
    writeJournal({ events: [], paused: false })

    await expect(runV3Execution(makeState(), { runDir, scenarioFilter: ['no-such-unit'] }, manifest))
      .rejects.toThrow(new RegExp(`none are runnable and none are in flight.*${UNIT_ID}`))
  })
})
