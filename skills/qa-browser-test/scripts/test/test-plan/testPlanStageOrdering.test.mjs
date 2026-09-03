// Characterization: the ORDER in which test-plan/testPlanStage.mjs's runTestPlan
// runs its guards, and the guards no other suite constructs the discriminating
// state for.
//
// Written BEFORE that function was decomposed and confirmed green against the
// pre-decomposition 119-line function, so it is evidence about behavior rather
// than a description of the post-split module layout. Every fact below was probed
// pre-split by mutate-observe-revert; the ones that did not bite then are exactly
// the ones this file adds.
//
// These are IN-PROCESS calls to runTestPlan, not subprocess runs through
// runStage.mjs. That is deliberate: the sibling suites (runStageTestPlanV2Dispatch,
// runStageRetry, coverageContractE2E) all drive the whole stage, and a whole-stage
// driver cannot pin a guard that stageDispatch's own entry steps already satisfy —
// nor can it distinguish "the guard returned" from "the guard was never reached".
// State is built with loadState so it carries the taskPath/runPath saveState writes
// through; a hand-built state object fails downstream for reasons unrelated to the
// guard under test.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runTestPlan } from '../../lib/test-plan/testPlanStage.mjs'
import { loadState, saveState, updateStageStatus } from '../../lib/run-context/workflowState.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../../lib/pipeline/stageLimits.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'

// A v1 plan: no `Iterates:` member anywhere, so isCoverageContractV2 is false and
// generateCoverageExecutionManifest returns null (and writes nothing).
const V1_PLAN_MD = `Legacy QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric renders correctly
            - Given a report
                - Then it renders
`

// A v2 plan: one `Iterates:` declaration, bound exactly by V2_OBJECTS below, so the
// fixture-coverage assert passes and a manifest is frozen to disk.
const V2_PLAN_MD = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: metric-data-type = Date; String
                - Given a report with a Date metric
                    - Then it renders formatted
`

const V2_OBJECTS = {
  standalone_files: [],
  strategy_objects: [
    { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] },
  ],
  iteration_fixture_bindings: [
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
  ],
}

const V3_CHECK = {
  id: 'check_00000001', display_id: 'CHK-1', action_kind: 'ui', oracle_kind: 'state',
  action: 'perform action 1', oracle: 'observe result 1', values: [],
}

const V3_CAMPAIGN = {
  id: 'campaign_00000001', display_id: 'CMP-1', priority: 'P0',
  risk_refs: [], fixture: 'RPT_Fixture_A', fixture_binding: 'bound', setup_ref: null,
  route: 'browser', status: 'pending', scenario_titles: ['Scenario 1'],
  required_initial_state: [], state_mutations: [],
  reset_strategy: { kind: 'none', evidence_ref: null },
  idempotent: true, depends_on: [], must_run_in_order: false,
  master: { surface: 'Library-Report', mode: 'authoring', selection_reason: 'evidence-named surface', rejected_coordinates: [] },
  canaries: [], checks: [V3_CHECK],
}

const v3ContractFor = (planText) => ({
  execution_contract_schema_version: 1,
  browser_coverage_contract_version: 3,
  feature_id: 'BCIN-9999',
  plan_sha256: createHash('sha256').update(planText).digest('hex'),
  knowledge_feedback: [], campaigns: [V3_CAMPAIGN], manual_gates: [], deferred_coverage: [], id_migrations: [],
})

const MANIFEST = 'coverage_execution_manifest.json'
const SPAWN_MANIFEST = 'spawn_manifest_test_plan.json'

describe('runTestPlan — guard order (characterization)', () => {
  let runDir
  let priorMode
  let priorDebug

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'test-plan-order-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    // runTestPlan calls generateCoverageExecutionManifest with no env argument, so
    // the v3 rollout gate reads process.env. Pin it rather than inherit whatever the
    // ambient shell carries; 'enforce' is resolveRolloutMode's own default.
    priorMode = process.env.QA_EXECUTION_CONTRACT_MODE
    priorDebug = process.env.DEBUG_MODE
    process.env.QA_EXECUTION_CONTRACT_MODE = 'enforce'
    process.env.QA_CLARIFICATION_LEGACY = '1'
    delete process.env.DEBUG_MODE
  })

  afterEach(() => {
    delete process.env.QA_CLARIFICATION_LEGACY
    if (priorMode === undefined) delete process.env.QA_EXECUTION_CONTRACT_MODE
    else process.env.QA_EXECUTION_CONTRACT_MODE = priorMode
    if (priorDebug === undefined) delete process.env.DEBUG_MODE
    else process.env.DEBUG_MODE = priorDebug
    rmSync(runDir, { recursive: true, force: true })
  })

  const writePlan = (md) => writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), md)
  const writeObjects = (objects) => writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(objects))
  const writeEnvironment = () =>
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'ORD', envs: {} }))
  const writeSidecar = (contract) =>
    writeFileSync(join(runDir, 'context', 'qa_execution_contract.json'), JSON.stringify(contract))

  const seedEvents = (count, kind = 'spawn', stage = 'test_plan') => {
    const lines = Array.from({ length: count }, (_, i) =>
      JSON.stringify({ kind, stage, attempt: i + 1, subagent: 'qa-test-planner', timestamp: '2026-01-01T00:00:00Z' }))
    writeFileSync(join(runDir, 'events.jsonl'), lines.map((l) => `${l}\n`).join(''), { flag: 'a' })
  }

  const readEventLines = () =>
    (existsSync(join(runDir, 'events.jsonl'))
      ? readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean)
      : []).map((l) => JSON.parse(l))

  /**
   * Seeds task.json/run.json for `testPlanStatus`, then returns the loadState-built
   * state. The strategy-test run dir is real and ACTIVE — the v1 dispatch path
   * asserts it at the stage boundary, and a stub path throws before the guard under
   * test is reached.
   */
  const seedState = async (testPlanStatus) => {
    const seeded = await loadState(runDir, { runId: 'ORD-1', qaPlanPath: '/plan.md', flags: { headless: true } })
    const withInit = updateStageStatus(seeded.task, 'init', 'completed')
    const task = updateStageStatus(withInit, 'test_plan', testPlanStatus)
    const run = { ...seeded.run, strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'ORD-1' }) }
    await saveState({ ...seeded, task, run })
    return loadState(runDir, { runId: 'ORD-1', qaPlanPath: '/plan.md', flags: { headless: true } })
  }

  // O1: the manifest is generated BEFORE the completed short-circuit, not after.
  // A v2 run whose test_plan already completed still freezes
  // coverage_execution_manifest.json on its way to returning state untouched. The
  // two statements read as independent; they are not, and Stage 4 downstream reads
  // that file.
  it('O1: generateCoverageExecutionManifest runs before the completed short-circuit', async () => {
    writePlan(V2_PLAN_MD)
    writeObjects(V2_OBJECTS)
    writeEnvironment()
    const state = await seedState('completed')
    expect(existsSync(join(runDir, MANIFEST))).toBe(false)

    const result = await runTestPlan(state, { runDir })

    expect(existsSync(join(runDir, MANIFEST))).toBe(true)
    expect(result).toBe(state)
  })

  // O2: the completed short-circuit returns the SAME state object — not a copy, not
  // a re-derived one — and appends nothing. Identity is the discriminator: every
  // other exit from this function builds a new object.
  it('O2: a completed stage returns the identical state and writes no spawn manifest', async () => {
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    const state = await seedState('completed')

    const result = await runTestPlan(state, { runDir })

    expect(result).toBe(state)
    expect(existsSync(join(runDir, SPAWN_MANIFEST))).toBe(false)
    expect(readEventLines()).toEqual([])
  })

  // O3: the v3 branch pre-empts both the v2 dispatch and the v1 builder. Under
  // `enforce` with a validated sidecar, the stage completes from the projection
  // alone — no wave manifest, no v1 spawn manifest, no SpawnSignal.
  it('O3: a v3 manifest projects and completes without reaching either legacy path', async () => {
    writePlan(V2_PLAN_MD)
    writeObjects(V2_OBJECTS)
    writeEnvironment()
    writeSidecar(v3ContractFor(V2_PLAN_MD))
    const state = await seedState('pending')

    const result = await runTestPlan(state, { runDir })

    expect(result.task.stages.test_plan.status).toBe('completed')
    expect(result.task.scenarios.map((s) => s.id)).toEqual(['campaign_00000001:master'])
    expect(existsSync(join(runDir, SPAWN_MANIFEST))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, MANIFEST), 'utf8')).coverage_contract_version).toBe(3)
    const stageEvents = readEventLines().filter((event) => event.stage === 'test_plan')
    expect(stageEvents.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(result.task.stages.test_plan).toMatchObject({
      execution_mode: 'deterministic_projection',
      expected_llm_calls: 0,
      execution_steps: [
        { name: 'execution_contract_ingest' },
        { name: 'schema_digest_validation' },
        { name: 'manifest_freeze' },
        { name: 'scenario_projection', counts: { scenarios: 1 } },
      ],
    })
    expect(result.task.stages.test_plan.execution_mode_reason).toBeTruthy()
    expect(Date.parse(stageEvents[0].timestamp)).toBeLessThanOrEqual(Date.parse(stageEvents[1].timestamp))
  })

  it('O3b: a v3 ingest failure still records an ordered terminal envelope', async () => {
    writePlan(V2_PLAN_MD)
    writeObjects(V2_OBJECTS)
    writeEnvironment()
    writeSidecar({ ...v3ContractFor(V2_PLAN_MD), plan_sha256: 'wrong-digest' })
    const state = await seedState('pending')

    await expect(runTestPlan(state, { runDir })).rejects.toThrow()

    const stageEvents = readEventLines().filter((event) => event.stage === 'test_plan')
    expect(stageEvents.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(Date.parse(stageEvents[0].timestamp)).toBeLessThanOrEqual(Date.parse(stageEvents[1].timestamp))
  })

  // O4: the v1 spawn count is read AFTER the v2 branch returns, so the v1 retry cap
  // can never strangle a v2 planner wave. A v2 run carrying MAX_SPAWN_ATTEMPTS
  // test_plan spawn events and an in_progress stage delegates to
  // runProgressPlanningStage instead of throwing "failed after N spawn attempts".
  it('O4: a v2 run at the v1 retry cap dispatches its wave instead of throwing', async () => {
    writePlan(V2_PLAN_MD)
    writeObjects(V2_OBJECTS)
    writeEnvironment()
    seedEvents(MAX_SPAWN_ATTEMPTS)
    const state = await seedState('in_progress')

    // The v2 branch delegates; the wave dispatch ends in a SpawnSignal of its own.
    // What matters is WHICH exit was taken, so assert on the error shape, never on
    // the mere fact that something threw.
    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)
    expect(error?.type).toBe('SpawnSignal')
    expect(error?.message ?? '').not.toContain('spawn attempts')
  })

  // O5: Fix A1 — the v2 branch re-reads task.json from disk and prefers ITS
  // scenarios over the in-memory ones it was handed, so the delegate's own
  // saveState cannot clobber the freeze-time seed back to the pre-freeze array.
  // Recorded as behavior, not endorsed: whether that re-sync is still needed now
  // that the stage-entry reconcile exists is an open product question, untouched
  // here.
  //
  // The discriminator is the EMPTY in-memory array, not a sentinel written to
  // disk: the freeze writes task.json itself mid-call, so any hand-seeded marker
  // is overwritten before the re-sync reads it and the test would pass whether or
  // not the re-sync exists.
  it('O5: a fresh v2 freeze\'s on-disk seed survives the delegate\'s own saveState', async () => {
    writePlan(V2_PLAN_MD)
    writeObjects(V2_OBJECTS)
    writeEnvironment()
    const state = await seedState('pending')
    expect(state.task.scenarios).toEqual([])

    await runTestPlan(state, { runDir }).catch(() => null)

    const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(saved.scenarios.length).toBeGreaterThan(0)
  })

  // O5b: the other arm of the same guard. A v2 RESUME (manifest already frozen, so
  // nothing re-seeds task.json this call) with no task.json on disk falls back to
  // the in-memory state rather than dereferencing a null — the `freshTask ?` test
  // is load-bearing, and without it this is a TypeError, not a fallback.
  it('O5b: a v2 resume with no task.json on disk falls back to the in-memory state', async () => {
    writePlan(V2_PLAN_MD)
    writeObjects(V2_OBJECTS)
    writeEnvironment()
    const state = await seedState('pending')
    await runTestPlan(state, { runDir }).catch(() => null)
    expect(existsSync(join(runDir, MANIFEST))).toBe(true)
    rmSync(join(runDir, 'task.json'))

    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)

    expect(error?.name).not.toBe('TypeError')
    expect(existsSync(join(runDir, 'task.json'))).toBe(true)
  })

  // O6: mdExists is consulted ONLY under in_progress. A PENDING v1 stage whose
  // test_progress.md is already on disk re-dispatches rather than completing — the
  // resume check is gated on the stage status first, and the artifact second.
  it('O6: a pending v1 stage re-dispatches even when test_progress.md already exists', async () => {
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    writeFileSync(join(runDir, 'test_progress.md'), '# Test Progress\n')
    const state = await seedState('pending')

    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)

    expect(error?.type).toBe('SpawnSignal')
    expect(existsSync(join(runDir, SPAWN_MANIFEST))).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).stages.test_plan.status).toBe('in_progress')
  })

  // O7: the retry cap is `>=`, and the run that trips it appends NO further spawn
  // event and writes no manifest — it is a hard failure, not one more attempt.
  it('O7: at MAX_SPAWN_ATTEMPTS the v1 resume throws and appends no spawn event', async () => {
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    seedEvents(MAX_SPAWN_ATTEMPTS)
    const state = await seedState('in_progress')

    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)

    expect(error?.type).toBeUndefined()
    expect(error?.message).toBe(
      `test_plan stage failed after ${MAX_SPAWN_ATTEMPTS} spawn attempts. Missing: test_progress.md`)
    expect(readEventLines().filter((e) => e.kind === 'spawn')).toHaveLength(MAX_SPAWN_ATTEMPTS)
    expect(existsSync(join(runDir, SPAWN_MANIFEST))).toBe(false)
  })

  // O8: one under the cap, the same state falls THROUGH the resume block into the
  // builder — the problem entry is recorded first, then the dispatch happens, and
  // the new spawn event carries count + 1. DEBUG_MODE is required: debugAppend is a
  // no-op without it, and it writes debug.md (not debug_log.md).
  it('O8: below the cap the resume records the problem and then dispatches attempt N+1', async () => {
    process.env.DEBUG_MODE = 'true'
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    seedEvents(MAX_SPAWN_ATTEMPTS - 1)
    const state = await seedState('in_progress')

    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)

    expect(error?.type).toBe('SpawnSignal')
    const debugMd = readFileSync(join(runDir, 'debug.md'), 'utf8')
    const problemIdx = debugMd.indexOf(`test_plan output missing after spawn attempt ${MAX_SPAWN_ATTEMPTS - 1}`)
    const buildIdx = debugMd.indexOf('test_plan:build')
    expect(problemIdx).toBeGreaterThan(-1)
    expect(buildIdx).toBeGreaterThan(problemIdx)
    const spawns = readEventLines().filter((e) => e.kind === 'spawn' && e.stage === 'test_plan')
    expect(spawns.at(-1).attempt).toBe(MAX_SPAWN_ATTEMPTS)
  })

  // O10: the v1 rewrite branch. A pending v1 stage with review_feedback.md on disk
  // builds the REWRITE prompt, carrying the feedback into the dispatched manifest.
  //
  // Found by probing, not by reading: replacing the `feedback ?` selector with a
  // constant `false` — so every v1 run builds the fresh prompt — left the entire
  // suite green. The v2 sibling asserts the NEGATIVE of this ("a stray
  // review_feedback.md does not change the v2 wave dispatch"), and nothing asserted
  // the positive for v1.
  it('O10: a v1 stage with review_feedback.md builds the rewrite prompt, not the fresh one', async () => {
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    writeFileSync(join(runDir, 'review_feedback.md'), 'Scenario A is missing its teardown step.')
    const state = await seedState('pending')

    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)

    expect(error?.type).toBe('SpawnSignal')
    const manifest = readFileSync(join(runDir, SPAWN_MANIFEST), 'utf8')
    expect(manifest).toContain('## Previous Review Feedback')
    expect(manifest).toContain('Scenario A is missing its teardown step.')
  })

  // O11: the spawn counter is scoped to the test_plan stage, so another stage's
  // spawn history can never consume this stage's retry budget.
  //
  // Also found by probing: dropping `&& e.stage === 'test_plan'` from the filter left
  // the suite green, because no fixture mixed stages. Here the run carries enough
  // dependency_classification spawns to blow the cap on their own, and the stage must
  // still dispatch rather than throw.
  it('O11: another stage\'s spawn events never count against the test_plan retry budget', async () => {
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    seedEvents(MAX_SPAWN_ATTEMPTS, 'spawn', 'dependency_classification')
    seedEvents(1)
    const state = await seedState('in_progress')

    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)

    expect(error?.type).toBe('SpawnSignal')
    const spawns = readEventLines().filter((e) => e.kind === 'spawn' && e.stage === 'test_plan')
    expect(spawns.at(-1).attempt).toBe(2)
  })

  // O12: the operator-facing hint recorded when the retry budget is spent. Nothing
  // asserted this string, so it could be reworded — or lost — silently; O7 pins the
  // thrown message, this pins what the operator is actually told to go look at.
  it('O12: the exhausted-retry problem entry carries the operator hint', async () => {
    process.env.DEBUG_MODE = 'true'
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    seedEvents(MAX_SPAWN_ATTEMPTS)
    const state = await seedState('in_progress')

    await runTestPlan(state, { runDir }).catch(() => null)

    expect(readFileSync(join(runDir, 'debug.md'), 'utf8'))
      .toContain('Subagent failed to write output file — check absolute path and directory permissions.')
  })

  // O9: the review_feedback.md read swallows EVERY error, not just ENOENT. A
  // directory at that path throws EISDIR, and the stage still builds the FRESH
  // prompt rather than propagating — the breadth of that catch is behavior, and
  // nothing else constructs a non-ENOENT failure for it.
  it('O9: an unreadable review_feedback.md is swallowed and yields the fresh prompt', async () => {
    writePlan(V1_PLAN_MD)
    writeEnvironment()
    mkdirSync(join(runDir, 'review_feedback.md'))
    const state = await seedState('pending')

    const error = await runTestPlan(state, { runDir }).then(() => null, (e) => e)

    expect(error?.type).toBe('SpawnSignal')
    const manifest = JSON.parse(readFileSync(join(runDir, SPAWN_MANIFEST), 'utf8'))
    expect(JSON.stringify(manifest)).not.toContain('Previous Review Feedback')
  })
})
