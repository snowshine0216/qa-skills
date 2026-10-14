import { mkdtemp, mkdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { terminationRequestPath } from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { auxiliaryProposalDigest } from '../../lib/execution-control/auxiliaryIdentity.mjs'
import { withDispatchAdvanceLock } from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { installRuntimeBinding, withDispatchIdentity } from '../dispatch-control/terminationLifecycleFixtures.mjs'
import { generateCoverageExecutionManifest } from '../../lib/coverage-contract/manifestGeneration.mjs'
import { replaceObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { buildClarificationClosure } from '../../../../qa-plan-orchestrator/scripts/lib/clarification/closure.mjs'
import { readLiveProgress } from '../../lib/execution-control/liveProgressRepository.mjs'
import { runInit } from '../../lib/pipeline/initStage.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const json = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
const empty = () => ({ commits: [], retries: [], exhausted: [], active: [], termination_required: [] })
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const readiness = (runId = 'run-adaptive') => {
  const envelope = {
    schema_version: 'qbt-auxiliary/v1',
    subtype: 'readiness', run_id: runId,
    scope: { environment_build: 'env@1', surface: 'library', capability_id: 'C' },
    reset_epoch: 'epoch-1', parent_planned_ids: ['A', 'B'],
    body: { steps: ['Verify C'], oracle: { kind: 'ready', expected: true },
      required_evidence: ['evidence/c.json'], reset_recipe: [] },
    budgets: { max_active_seconds: 300, max_attempts: 2 }, lease_requirements: {},
    reason: 'prerequisite_unverified',
  }
  return {
  request_id: 'readiness-C', subtype: 'readiness', run_id: runId,
    ...envelope, proposal_digest: auxiliaryProposalDigest(envelope),
  }
}

const RAW_SOURCE = `Raw authority plan
- Functional
    - Coverage
        - Raw scenario <P1>
            - Iterates: data-type = Date
            - Requires fixture capabilities: column-axis
            - Open the report
                - It renders
`
const RAW_FREE_SOURCE = `Raw-free authority plan
- Functional
    - Coverage
        - Raw-free scenario <P1>
            - Open the report
                - It renders
`

async function executeRawCase({ manifest = null, mode = 'enforce', sourceDigest = sha256(RAW_SOURCE),
  preparationSchema = 'qbt-execution-policy-preparation/v2', includeSource = true,
  sourceText = RAW_SOURCE }) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-raw-case-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  const task = { run_id: 'raw-case', stages: { execution: { status: 'pending' } },
    scenarios: [{ id: 'scenario-01', requires: [] }] }
  if (includeSource) await writeFile(join(runDir, 'context', 'qa_plan_input.md'), sourceText)
  await json(join(runDir, 'context', 'execution_policy_preparation.json'), {
    schema_version: preparationSchema, run_id: task.run_id, mode, status: 'preparing',
    ...(sourceDigest === null ? {} : { source_plan_sha256: sourceDigest }),
  })
  if (manifest) await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
  await json(join(runDir, 'task.json'), task)
  await json(join(runDir, 'run.json'), { run_id: task.run_id })
  await writeFile(join(runDir, 'test_progress.md'), `# Test Progress — raw-case

## Scenarios

### scenario-01 — Raw scenario (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open the report

**Expected:** It renders.
`)
  const state = { task, run: { run_id: task.run_id }, taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json') }
  const error = await runExecution(state, { runDir,
    advanceObjectLifecycle: async () => empty(), advanceV3Lifecycle: async () => empty(),
    advanceClassicLifecycle: async () => empty() }).then(() => null, (cause) => cause)
  return { error, runDir }
}

async function activeAttempt() {
  const runDir = await mkdtemp(join(await realpath(tmpdir()), 'qbt-adaptive-dispatch-'))
  await mkdir(join(runDir, 'evidence'), { recursive: true })
  await json(join(runDir, 'task.json'), { run_id: 'run-adaptive', scenarios: [] })
  await json(join(runDir, 'run.json'), { run_id: 'run-adaptive' })
  await json(join(runDir, 'evidence', 'c.json'), { source: true })
  const record = withDispatchIdentity({
    stage: 'execution', unit_kind: 'scenario', unit_id: 'A', generation: 1,
    manifest_path: join(runDir, 'spawn_manifest.json'), request_index: 0,
    output_path: join(runDir, 'scenarios', 'A', 'attempts', '1', 'result.json'),
  })
  await recordStageDispatches(runDir, [record])
  await installRuntimeBinding(runDir, record, {
    spawnedAt: '2026-09-22T12:00:00.000Z', boundAt: '2026-09-22T12:00:01.000Z',
  })
  return { runDir, record }
}

describe('adaptive dispatch public integration', () => {
  it('halts fresh opt-in execution on unresolved parsed fixture capabilities before any booking', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-raw-policy-entry-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    const source = `Raw capability plan
- Functional
    - Axis coverage
        - Render every declared value <P1>
            - Iterates: metric-data-type = Date
            - Applies to: Library-Dashboard / view
            - Requires fixture capabilities: column-axis
            - Open the dashboard
                - The column axis renders
        - Independent scenario <P1>
            - Open help
                - Help renders
`
    const unitId = 'scenario-01--Library-Dashboard--view'
    const sourcePath = join(runDir, 'source-plan.md')
    await writeFile(sourcePath, source)
    const initialTask = defaultTask('run-raw-entry', sourcePath, {}, {})
    const priorMode = process.env.QA_BROWSER_EXECUTION_POLICY_MODE
    process.env.QA_BROWSER_EXECUTION_POLICY_MODE = 'enforce'
    let initialized
    try {
      initialized = await runInit({ task: initialTask, run: defaultRun(initialTask.run_id) },
        { runDir, qaPlan: sourcePath })
    } finally {
      if (priorMode === undefined) delete process.env.QA_BROWSER_EXECUTION_POLICY_MODE
      else process.env.QA_BROWSER_EXECUTION_POLICY_MODE = priorMode
    }
    const task = { ...initialized.task,
      scenarios: [{ id: 'scenario-01', requires: [] }, { id: 'scenario-02', requires: [] }] }
    await json(join(runDir, 'context', 'qa_clarification_closure.json'), buildClarificationClosure({
      featureId: task.run_id, planSha256: sha256(source), claims: [],
      now: '2026-09-23T00:00:00.000Z',
    }))
    expect(JSON.parse(await readFile(join(runDir, 'context', 'execution_policy_preparation.json'), 'utf8')))
      .toMatchObject({ schema_version: 'qbt-execution-policy-preparation/v2', run_id: task.run_id,
        mode: 'enforce', source_plan_sha256: sha256(source) })
    await json(join(runDir, 'task.json'), task)
    await json(join(runDir, 'run.json'), initialized.run)
    await replaceObjectsManifest(runDir, { strategy_objects: [{ name: 'DASHBOARD_AXIS',
      covers_iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] }],
      standalone_files: [], iteration_fixture_bindings: [{ source_scenario_id: 'scenario-01',
        dimension: 'metric-data-type', value: 'Date', fixture_name: 'DASHBOARD_AXIS' }] })
    const manifest = await generateCoverageExecutionManifest(runDir)
    expect(manifest).toMatchObject({ coverage_contract_version: 2,
      source_scenarios: [{ id: 'scenario-01' }, { id: 'scenario-02' }] })
    expect(manifest.execution_units.find((unit) => unit.id === unitId)).toMatchObject({
      source_scenario_id: 'scenario-01', surface: 'Library-Dashboard', kind: 'browser' })
    expect(await generateCoverageExecutionManifest(runDir)).toEqual(manifest)
    const state = { task, run: initialized.run, taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json') }

    const error = await runExecution(state, { runDir,
      advanceObjectLifecycle: async () => empty(), advanceV3Lifecycle: async () => empty(),
      advanceClassicLifecycle: async () => empty() }).then(() => null, (cause) => cause)

    expect(error).toMatchObject({ code: 'PREREQUISITE_BINDINGS_UNRESOLVED',
      policy_admission: { reason: 'bindings_unresolved', affected_unit_ids: [unitId],
        raw_capabilities: [{ source_scenario_id: 'scenario-01', token: 'column-axis', op: '=' }] } })
    expect(await readFile(join(runDir, 'events.jsonl'), 'utf8').catch(() => ''))
      .not.toContain('"kind":"scenario_start"')
    await expect(readFile(join(runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
    expect(readLiveProgress(runDir).policy_admission).toMatchObject({
      state: 'needs_attention', reason: 'bindings_unresolved',
      affected_unit_ids: [unitId], next_action: 'supply_typed_bindings',
    })
    await json(join(runDir, 'context', 'environment.json'), { project: 'changed-after-freeze' })
    const stale = await runExecution(state, { runDir,
      advanceObjectLifecycle: async () => empty(), advanceV3Lifecycle: async () => empty(),
      advanceClassicLifecycle: async () => empty() }).then(() => null, (cause) => cause)
    expect(stale?.message).toMatch(/stale manifest/)
  })

  it.each([
    ['v1 without a manifest', null, 'mapping_unsupported', 'obtain_supported_mapping'],
    ['v3 campaign', { coverage_contract_version: 3, execution_units: [] },
      'mapping_unsupported', 'obtain_supported_mapping'],
    ['v2 null surface', { coverage_contract_version: 2, source_scenarios: [{ id: 'scenario-01' }],
      execution_units: [{ id: 'U-null', source_scenario_id: 'scenario-01', surface: null, kind: 'browser' }] },
    'mapping_unsupported', 'obtain_supported_mapping'],
    ['v2 non-browser unit', { coverage_contract_version: 2, source_scenarios: [{ id: 'scenario-01' }],
      execution_units: [{ id: 'U-library', source_scenario_id: 'scenario-01',
        surface: 'Library-Report', kind: 'browser' },
      { id: 'U-workstation', source_scenario_id: 'scenario-01',
        surface: 'Workstation-Report', kind: 'unsupported' }] },
    'mapping_unsupported', 'obtain_supported_mapping'],
  ])('fails closed before booking for unsupported raw authority: %s', async (_label, manifest, reason, action) => {
    const { error, runDir } = await executeRawCase({ manifest })
    expect(error).toMatchObject({ code: 'PREREQUISITE_BINDINGS_AUTHORITY_UNSUPPORTED',
      policy_admission: { reason, next_action: action } })
    expect(await readFile(join(runDir, 'events.jsonl'), 'utf8').catch(() => '')).toBe('')
  })

  it('rejects an init-frozen raw plan swapped to raw-free bytes before booking', async () => {
    const manifest = { coverage_contract_version: 2,
      source_scenarios: [{ id: 'scenario-01' }], execution_units: [{ id: 'U-A',
        source_scenario_id: 'scenario-01', surface: 'Library-Report', kind: 'browser' }] }

    const { error, runDir } = await executeRawCase({ manifest, sourceText: RAW_FREE_SOURCE })

    expect(error).toMatchObject({ code: 'PREREQUISITE_BINDINGS_AUTHORITY_UNSUPPORTED',
      policy_admission: { reason: 'source_changed', next_action: 'restart_with_current_plan' } })
    expect(await readFile(join(runDir, 'events.jsonl'), 'utf8').catch(() => '')).toBe('')
    await expect(readFile(join(runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('revalidates policy authority after lifecycle effects before any booking', async () => {
    const manifest = { coverage_contract_version: 2,
      source_scenarios: [{ id: 'scenario-01' }], execution_units: [{ id: 'U-A',
        source_scenario_id: 'scenario-01', surface: 'Library-Report', kind: 'browser' }] }
    let runDirForEffect
    const executionOptions = {
      captureLifecycle: async () => ({ ...empty(), owner: 'review-owner',
        external_intents: [{ intent_id: 'swap-source' }] }),
      performIntents: async () => {
        await writeFile(join(runDirForEffect, 'context', 'qa_plan_input.md'), RAW_SOURCE)
        return [{ intent_id: 'swap-source', status: 'completed' }]
      },
      finalizeLifecycle: async () => empty(),
    }
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-lifecycle-policy-race-'))
    runDirForEffect = runDir
    await mkdir(join(runDir, 'context'), { recursive: true })
    const task = { run_id: 'lifecycle-race', stages: { execution: { status: 'pending' } },
      scenarios: [{ id: 'scenario-01', requires: [] }] }
    await writeFile(join(runDir, 'context', 'qa_plan_input.md'), RAW_FREE_SOURCE)
    await json(join(runDir, 'context', 'execution_policy_preparation.json'), {
      schema_version: 'qbt-execution-policy-preparation/v2', run_id: task.run_id,
      mode: 'enforce', status: 'preparing', source_plan_sha256: sha256(RAW_FREE_SOURCE),
    })
    await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
    await json(join(runDir, 'task.json'), task)
    await json(join(runDir, 'run.json'), { run_id: task.run_id })
    await writeFile(join(runDir, 'test_progress.md'), `# Test Progress

## Scenarios

### scenario-01 — Raw-free scenario (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Open the report
`)
    const state = { task, run: { run_id: task.run_id }, taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json') }

    const error = await runExecution(state, { runDir,
      advanceObjectLifecycle: async () => empty(), advanceV3Lifecycle: async () => empty(),
      advanceClassicLifecycle: async () => empty(), ...executionOptions }).then(() => null, (cause) => cause)

    expect(error).toMatchObject({ code: 'PREREQUISITE_BINDINGS_AUTHORITY_UNSUPPORTED',
      policy_admission: { reason: 'source_changed' } })
    expect(await readFile(join(runDir, 'events.jsonl'), 'utf8').catch(() => ''))
      .not.toContain('"kind":"scenario_start"')
  })

  it.each([
    ['changed v2 source', { sourceDigest: 'stale' }, 'source_changed'],
    ['digest-less historical preparation', { sourceDigest: null,
      preparationSchema: 'qbt-execution-policy-preparation/v1' }, 'source_unverifiable'],
    ['missing v2 source', { includeSource: false }, 'source_unverifiable'],
  ])('requires a current-plan restart for %s', async (_label, preparation, reason) => {
    const manifest = { coverage_contract_version: 2,
      source_scenarios: [{ id: 'scenario-01' }], execution_units: [{ id: 'U-A',
        source_scenario_id: 'scenario-01', surface: 'Library-Report', kind: 'browser' }] }
    const { error, runDir } = await executeRawCase({ manifest, ...preparation })
    expect(error).toMatchObject({ code: 'PREREQUISITE_BINDINGS_AUTHORITY_UNSUPPORTED',
      policy_admission: { reason, next_action: 'restart_with_current_plan' } })
    expect(await readFile(join(runDir, 'events.jsonl'), 'utf8').catch(() => '')).toBe('')
  })

  it('keeps a real no-manifest v1 raw run legacy when policy mode is off', async () => {
    const { error, runDir } = await executeRawCase({ mode: 'off' })
    expect(error?.code ?? '').not.toMatch(/PREREQUISITE_BINDINGS|POLICY_AUTHORITY/)
    await expect(readFile(join(runDir, 'context', 'execution_policy_commit.json'), 'utf8'))
      .rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('runs recorded lifecycle effects while the dispatch lock is released', async () => {
    const { runAfterLifecycleEffects } = await import(
      '../../lib/dispatch-control/lifecycleEffectBoundary.mjs'
    )
    const runDir = await mkdtemp(join(await realpath(tmpdir()), 'qbt-lifecycle-boundary-'))
    let releaseEffect
    let effectEntered
    const entered = new Promise((resolve) => { effectEntered = resolve })
    const release = new Promise((resolve) => { releaseEffect = resolve })
    const operation = runAfterLifecycleEffects({ runDir,
      captureLifecycle: async () => ({ external_intents: [{ id: 'close' }], owner: 'owner' }),
      performIntents: async () => { effectEntered(); await release; return [{ ok: true }] },
      finalizeLifecycle: async () => ({ termination_required: [], finalized: true }),
    }, async (_claim, aggregate) => aggregate)
    await entered
    let competingEntered = false
    const competing = withDispatchAdvanceLock(runDir, async () => { competingEntered = true })
    await competing
    releaseEffect()
    expect(await operation).toMatchObject({ finalized: true })
    expect(competingEntered).toBe(true)
  })

  it('publishes missed-decision termination, real auxiliary work, and an atomic live snapshot', async () => {
    const { runDir, record } = await activeAttempt()
    const result = await advanceDispatchPoolOnDisk({
      runDir, observedAt: '2026-09-22T12:10:00.000Z',
      controlTick: async () => ({
        schema_version: 'qbt-control-tick/v1', observed_at: '2026-09-22T12:10:00.000Z',
        decisions: [], liveness_warnings: [], auxiliary_requests: [readiness()],
        termination_required: [{ kind: 'scenario', unit_id: 'A', generation: 1,
          reason: 'control_ack_missing' }],
      }),
      advanceObjectLifecycle: async () => empty(), advanceV3Lifecycle: async () => empty(),
      advanceClassicLifecycle: async () => empty(),
    })

    expect(result.control.termination_requests[0]).toMatchObject({ status: 'published',
      unit_id: 'A', generation: 1 })
    const requestPath = terminationRequestPath({ runDir, kind: 'scenario', unitId: 'A', generation: 1 })
    expect(JSON.parse(await readFile(requestPath, 'utf8'))).toMatchObject({
      dispatch_digest: record.dispatch_identity.dispatch_digest,
    })
    expect(result.control.work_ready).toHaveLength(1)
    const manifest = JSON.parse(await readFile(result.control.work_ready[0].manifest_path, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-scenario-executor')
    expect(manifest.requests[0].dispatch.env.QA_BROWSER_WORK_KIND).toBe('auxiliary')
    const snapshot = JSON.parse(await readFile(join(runDir, 'reports', 'live_progress.json'), 'utf8'))
    expect(snapshot).toMatchObject({ schema_version: 'qbt-live-progress/v1',
      generated_at: '2026-09-22T12:10:00.000Z' })
  })

  it('surfaces initial readiness before broad Stage-6 selection', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-readiness-entry-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    const manifest = { coverage_contract_version: 1, plan_sha256: 'plan', units: ['A', 'D'] }
    const task = { run_id: 'run-entry', stages: { execution: { status: 'pending' } }, scenarios: [
      { id: 'A', requires: [{ prerequisite_id: 'C',
        scope: readiness('run-entry').scope, reset_epoch: 'epoch-1', readiness_probe: readiness('run-entry').body }] },
      { id: 'D', domain_id: 'independent', requires: [] },
    ] }
    await json(join(runDir, 'task.json'), task)
    await json(join(runDir, 'run.json'), { run_id: 'run-entry' })
    await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
    await json(join(runDir, 'context', 'execution_policy_preparation.json'), {
      schema_version: 'qbt-execution-policy-preparation/v1', mode: 'enforce', status: 'preparing',
    })
    const state = { task, run: { run_id: 'run-entry' }, taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json') }

    const error = await runExecution(state, { runDir, controlTick: async () => ({
      schema_version: 'qbt-control-tick/v1', observed_at: '2026-09-22T12:00:00.000Z',
      decisions: [], liveness_warnings: [], termination_required: [],
      auxiliary_requests: [(() => {
        const { proposal_digest, ...probe } = readiness('run-entry')
        const approved = { ...probe, parent_planned_ids: ['A'] }
        return { ...approved, proposal_digest: auxiliaryProposalDigest(approved) }
      })()],
    }), advanceObjectLifecycle: async () => empty(), advanceV3Lifecycle: async () => empty(),
    advanceClassicLifecycle: async () => empty() }).then(() => null, (cause) => cause)

    expect(error).toMatchObject({ type: 'SpawnSignal' })
    const auxiliary = JSON.parse(await readFile(error.manifestPath, 'utf8'))
    expect(auxiliary.requests).toHaveLength(1)
    expect(auxiliary.requests[0].dispatch.env.QA_BROWSER_WORK_KIND).toBe('auxiliary')
    expect(await readFile(join(runDir, 'events.jsonl'), 'utf8').catch(() => '')).not.toContain('"id":"D"')
    const pointer = JSON.parse(await readFile(
      join(runDir, 'context', 'execution_policy_commit.json'), 'utf8',
    ))
    const bindings = JSON.parse(await readFile(pointer.bindings_path, 'utf8'))
    expect(bindings.bindings.find(({ unit_id }) => unit_id === 'A')).not.toHaveProperty('domain_id')
    expect(bindings.bindings.find(({ unit_id }) => unit_id === 'D')).toMatchObject({
      domain_id: 'independent',
    })
  })

  it('freezes v2 prerequisite bindings against exact manifest execution-unit identity', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-v2-policy-entry-'))
    await mkdir(join(runDir, 'context'), { recursive: true })
    const probe = readiness('run-v2-entry')
    const sourceRequirement = { prerequisite_id: 'source-C', scope: probe.scope,
      readiness_probe: probe.body }
    const manifest = { coverage_contract_version: 2, source_sha256: 'v2-plan',
      source_scenarios: [{ id: 'A' }], execution_units: [{ id: 'U-A',
        source_scenario_id: 'A' }] }
    const task = { run_id: 'run-v2-entry', stages: { execution: { status: 'pending' } },
      scenarios: [{ id: 'A', domain_id: 'source-domain', requires: [sourceRequirement] }] }
    const rawFreeSource = 'Typed-only plan\n- Category\n    - Subcategory\n        - Scenario\n            - Open the report\n'
    await json(join(runDir, 'task.json'), task)
    await json(join(runDir, 'run.json'), { run_id: 'run-v2-entry' })
    await json(join(runDir, 'coverage_execution_manifest.json'), manifest)
    await writeFile(join(runDir, 'context', 'qa_plan_input.md'), rawFreeSource)
    await json(join(runDir, 'context', 'execution_policy_preparation.json'), {
      schema_version: 'qbt-execution-policy-preparation/v2', run_id: task.run_id,
      mode: 'enforce', status: 'preparing', source_plan_sha256: sha256(rawFreeSource),
    })
    const state = { task, run: { run_id: 'run-v2-entry' }, taskPath: join(runDir, 'task.json'),
      runPath: join(runDir, 'run.json') }

    const error = await runExecution(state, { runDir,
      advanceObjectLifecycle: async () => empty(), advanceV3Lifecycle: async () => empty(),
      advanceClassicLifecycle: async () => empty() }).then(() => null, (cause) => cause)

    expect(error).toMatchObject({ type: 'SpawnSignal' })
    const pointer = JSON.parse(await readFile(
      join(runDir, 'context', 'execution_policy_commit.json'), 'utf8',
    ))
    const bindings = JSON.parse(await readFile(pointer.bindings_path, 'utf8'))
    expect(bindings.bindings).toEqual([{ unit_id: 'U-A', domain_id: 'source-domain',
      requires: [sourceRequirement] }])
    const auxiliary = JSON.parse(await readFile(error.manifestPath, 'utf8'))
    const auxId = auxiliary.requests[0].dispatch.env.QA_BROWSER_UNIT_ID
    const frozen = JSON.parse(await readFile(
      join(runDir, 'auxiliary', auxId, 'manifest.json'), 'utf8',
    ))
    expect(frozen.parent_planned_ids).toEqual(['U-A'])
    expect(frozen.body).toEqual(probe.body)
  })
})
