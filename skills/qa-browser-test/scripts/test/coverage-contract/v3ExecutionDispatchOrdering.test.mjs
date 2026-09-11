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
import { existsSync, mkdtempSync, rmSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyV3ProvenAbsences, runV3Execution, v3DispatchEntries,
} from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { buildV3Manifest } from '../../lib/coverage-contract/executionContractV3.mjs'
import { loadV3Runtime, V3_JOURNAL_FILENAME } from '../../lib/coverage-contract/v3ExecutionRuntime.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { projectV3Scenarios } from '../../lib/coverage-contract/v3DispatchProjection.mjs'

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
    scenarios: projectV3Scenarios(manifest),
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

  // V4: a typo must not silently turn into an empty or full run.
  it('V4: a scenarioFilter naming no manifest unit fails closed', async () => {
    writeJournal({ events: [], paused: false })

    await expect(runV3Execution(makeState(), { runDir, scenarioFilter: 'no-such-unit' }, manifest))
      .rejects.toThrow(/unknown scenario id.*no-such-unit/)
  })

  // V5: the filter is an INCLUDE list, so naming the unit keeps it runnable — the mirror
  // of V4, without which V4 would pass even if the filter were ignored entirely.
  it('V5: a scenarioFilter naming the unit keeps it runnable', async () => {
    writeJournal({ events: [], paused: false })

    const error = await runV3Execution(makeState(), { runDir, scenarioFilter: UNIT_ID }, manifest)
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
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8')
    expect(events).toMatch(/"kind":"scheduler_wait"/)
    expect(events).toMatch(/"reason":"awaiting_inflight"/)
  })

  // V7: the deadlock diagnosis survives, and now NAMES the stuck units. V6 and V7 are the
  // two halves of the split; without V7, V6 could pass by swallowing real deadlocks too.
  it('V7: outstanding work with nothing in flight still throws, naming the stuck units', async () => {
    writeJournal({ events: [], paused: false })
    const blockedContract = contract()
    blockedContract.campaigns[0].depends_on = ['missing-campaign']
    manifest = buildV3Manifest(blockedContract)

    await expect(runV3Execution(makeState(), { runDir }, manifest))
      .rejects.toThrow(new RegExp(`none are runnable and none are in flight.*${UNIT_ID}`))
  })
})

describe('runV3Execution — proven-absence disposition', () => {
  it('terminally journals a Pause-only unit without checking the executor binding or spawning', async () => {
    const pauseContract = contract()
    pauseContract.campaigns[0].master.mode = 'consumption'
    pauseContract.campaigns[0].checks[0] = {
      ...pauseContract.campaigns[0].checks[0],
      action: 'Open the More menu and inspect the Pause control',
      oracle: 'Pause is absent in consumption mode',
    }
    manifest = buildV3Manifest(pauseContract)
    writeJournal({ events: [], paused: false })
    writeFileSync(join(runDir, 'known_absences.json'), JSON.stringify({
      schema_version: 1,
      absences: [{
        key: 'library.pause-consumption-controls', error_code: 'UI_CONTROL_ABSENT',
        proving_unit: 'scenario-02', recorded_at: '2026-08-27T00:00:00.000Z',
        evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
      }],
    }))

    const result = await runV3Execution(makeState(), { runDir }, manifest)

    const canonical = JSON.parse(readFileSync(join(runDir, 'scenarios', UNIT_ID, 'result.json'), 'utf8'))
    const journal = JSON.parse(readFileSync(join(runDir, V3_JOURNAL_FILENAME), 'utf8'))
    expect(result.task.scenarios[0]).toMatchObject({ status: 'fail', testable: false })
    expect(canonical).toMatchObject({
      status: 'fail', failure_kind: 'product_assertion',
      status_reason: { code: 'PROVEN_ABSENCE', proving_unit: 'scenario-02' },
    })
    expect(journal.events).toEqual([
      expect.objectContaining({ unit_id: UNIT_ID, status: 'fail', attempt: 1 }),
    ])
    expect(existsSync(join(runDir, `spawn_manifest_exec_${UNIT_ID}.json`))).toBe(false)
  })

  it('projects mixed work and persists the generation-scoped dispatch/citation sidecars', async () => {
    const mixedContract = contract()
    mixedContract.campaigns[0].master.mode = 'consumption'
    mixedContract.campaigns[0].checks = [
      {
        ...mixedContract.campaigns[0].checks[0], id: 'check_pause',
        action: 'Inspect the Pause control', oracle: 'Pause is absent in consumption mode',
      },
      {
        ...mixedContract.campaigns[0].checks[0], id: 'check_export',
        action: 'Export the dossier to PDF', oracle: 'The PDF download succeeds',
      },
    ]
    manifest = buildV3Manifest(mixedContract)
    writeJournal({ events: [], paused: false })
    writeFileSync(join(runDir, 'known_absences.json'), JSON.stringify({
      schema_version: 1,
      absences: [{
        key: 'library.pause-consumption-controls', error_code: 'UI_CONTROL_ABSENT',
        proving_unit: 'scenario-02', recorded_at: '2026-08-27T00:00:00.000Z',
        evidence: { result_path: 'scenarios/scenario-02/result.json', screenshot: null },
      }],
    }))
    const state = makeState()

    const disposition = await applyV3ProvenAbsences({
      runDir, task: state.task, runnable: state.task.scenarios,
      runtime: await loadV3Runtime(runDir, manifest), events: [],
    })

    const projected = disposition.runnable[0]
    const scratchDir = join(runDir, 'scenarios', UNIT_ID, 'attempts/1/scratch')
    expect(projected.steps).toEqual([
      expect.objectContaining({ action: 'Export the dossier to PDF', check_id: 'check_export' }),
    ])
    expect(projected.proven_absence_projection).toMatchObject({
      dropped_checks: [expect.objectContaining({ check_id: 'check_pause' })],
      citation: { proving_unit: 'scenario-02' },
    })
    expect(JSON.parse(readFileSync(join(scratchDir, 'dispatched_scenario.json'), 'utf8'))).toEqual(projected)
    expect(JSON.parse(readFileSync(join(scratchDir, 'proven_absence_projection.json'), 'utf8')))
      .toEqual(projected.proven_absence_projection)
    const [entry] = v3DispatchEntries(
      [projected], { url: 'https://example.test' },
      { strategy_test_run_dir: '/strategy-run' }, { runDir: '/tmp/v3x' }, [], null,
    )
    expect(entry.prompt).not.toMatch(/Inspect the Pause control/)
    expect(entry.prompt.match(/scenarios\/scenario-02\/result\.json/g)).toHaveLength(1)
  })
})
