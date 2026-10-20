import { it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mkdtemp, mkdir, readFile, writeFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runTestPlan } from '../../lib/test-plan/testPlanStage.mjs'
import { generateCoverageExecutionManifest } from '../../lib/coverage-contract/manifestGeneration.mjs'
import { loadState, saveState, updateStageStatus } from '../../lib/run-context/workflowState.mjs'
import { initializeProgressStore, validateCanonicalProgress, mutateProgressUnit } from '../../lib/progress-tracking/progressStore.mjs'
import { createCheckpointPresentation } from '../../lib/test-plan/checkpointPresentation.mjs'
import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { approveProseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'
import { seedStrategyTestRun } from '../helpers/strategyTestRun.mjs'
const PLAN = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: metric-data-type = Date; String
                - Given a report with a Date metric
                    - Then it renders formatted
`
const objects = { standalone_files: [], strategy_objects: [{ name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] }],
  iteration_fixture_bindings: ['Date', 'String'].map((value) => ({ source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value, fixture_name: 'QA-MetricType-Report' })) }
const dirs = []
beforeEach(() => { vi.stubEnv('QA_EXECUTION_CONTRACT_MODE', 'enforce'); vi.stubEnv('QA_CLARIFICATION_LEGACY', '1') })
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(dirs.splice(0).map((p) => rm(p, { recursive: true, force: true }))) })
async function seedRun(plan = PLAN) {
  const runDir = await mkdtemp(join(tmpdir(), 'prose-default-reuse-')); dirs.push(runDir)
  await mkdir(join(runDir, 'context'))
  await writeFile(join(runDir, 'context/qa_plan_input.md'), plan)
  await writeFile(join(runDir, 'context/environment.json'), JSON.stringify({ project: 'ORD', envs: {} }))
  await writeFile(join(runDir, 'objects_to_create.json'), JSON.stringify(objects))
  const state = await loadState(runDir, { runId: 'synthetic-reuse-default', qaPlanPath: '/synthetic-plan.md', flags: {} })
  await saveState({ ...state, task: updateStageStatus(state.task, 'init', 'completed'),
    run: { ...state.run, strategy_test_run_dir: seedStrategyTestRun(join(runDir, '.strategy-test-run'), { runId: 'synthetic-reuse-default' }) } })
  const coverageManifest = await generateCoverageExecutionManifest(runDir)
  return { runDir, coverageManifest }
}
async function seedSource(prose = false) {
  const f = await seedRun()
  const context = { coverageManifest: f.coverageManifest, sourcePlanBytes: PLAN, sourcePlanSha256: sha256Bytes(PLAN), parsedPlan: parseQaPlan(PLAN),
    envInfo: { project: 'ORD', envs: {} }, objectsAggregate: objects, planAccess: null }
  if (prose) context.checkpointPresentation = createCheckpointPresentation({ manifest: f.coverageManifest, ...context,
    entries: f.coverageManifest.checks.map((c) => ({ unit_id: c.unit_id, check_id: c.check_id,
      text: `Open ${c.fixture_name} with ${c.value}; observe the source's formatted metric result.`, source_refs: [{ scenario_id: 'scenario-01', step_index: 0 }] })) })
  await initializeProgressStore(f.runDir, context)
  if (prose) {
    const check = f.coverageManifest.checks[0]
    await mutateProgressUnit(f.runDir, check.unit_id, 'runtime', (text) => updateCheckBoxById(text, check.check_id, 'pass', { ...context, unitId: check.unit_id }), context)
    await approveProseFixture(f.runDir, context, (await loadState(f.runDir)).task)
  }
  return { ...f, context }
}
async function invoke(runDir, reusePlanFrom) {
  try { return { result: await runTestPlan(await loadState(runDir), { runDir, ...(reusePlanFrom ? { reusePlanFrom } : {}) }) } }
  catch (error) {
    if (error.type !== 'SpawnSignal') throw error
    return { error, manifest: JSON.parse(await readFile(error.manifestPath, 'utf8')) }
  }
}
it('fresh v2 rejects a matching legacy cache and takes the same description prepass as the no-reuse control', async () => {
  const source = await seedSource(), dest = await seedRun(), control = await seedRun()
  const before = (await validateCanonicalProgress(source.runDir)).assembledText
  for (const [runDir, reuse] of [[dest.runDir, source.runDir], [control.runDir, undefined]]) {
    const outcome = await invoke(runDir, reuse)
    expect(outcome.error?.type).toBe('SpawnSignal')
    expect(outcome.manifest.requests.every((r) => r.dispatch.args.output_format === 'json')).toBe(true)
    await expect(access(join(runDir, 'test_progress'))).rejects.toThrow()
  }
  expect(JSON.parse(await readFile(join(dest.runDir, 'context/plan_reuse.json'), 'utf8')).copied).toEqual([])
  expect((await validateCanonicalProgress(source.runDir)).assembledText).toBe(before)
})
it('fresh v2 reuses an exact valid reviewed prose candidate with its actual digest and own pending glyphs', async () => {
  const source = await seedSource(true), dest = await seedRun()
  const before = await validateCanonicalProgress(source.runDir)
  const outcome = await invoke(dest.runDir, source.runDir)
  expect(outcome.result.task.stages.test_plan.status).toBe('completed')
  expect(outcome.manifest).toBeUndefined()
  const copied = await validateCanonicalProgress(dest.runDir)
  expect(copied.checkpointPresentationSha256).toBe(before.checkpointPresentationSha256)
  expect(copied.parsed.scenarios.flatMap((s) => s.checks).every((c) => c.status === 'pending')).toBe(true)
  expect(before.parsed.scenarios[0].checks[0].status).toBe('pass')
  expect(JSON.parse(await readFile(join(dest.runDir, 'context/plan_reuse.json'), 'utf8')).skipped_reason).toBeNull()
  await expect(access(join(dest.runDir, 'scenarios'))).rejects.toThrow()
})
it('an existing legacy completed run remains unchanged and a pending resume keeps the Markdown Setup wave', async () => {
  const f = await seedSource(), before = (await validateCanonicalProgress(f.runDir)).assembledText
  const pending = await invoke(f.runDir)
  expect(pending.manifest.requests.every((r) => r.dispatch.args.output_format === 'markdown')).toBe(true)
  const state = await loadState(f.runDir)
  await saveState({ ...state, task: updateStageStatus(state.task, 'test_plan', 'completed') })
  expect((await invoke(f.runDir, f.runDir)).result.task.stages.test_plan.status).toBe('completed')
  const progress = await validateCanonicalProgress(f.runDir)
  expect(progress.checkpointPresentation).toBeNull()
  expect(progress.assembledText).toBe(before)
})
it('v1 public planning keeps its historical Markdown route', async () => {
  const f = await seedRun(PLAN.replace('            - Iterates: metric-data-type = Date; String\n', ''))
  const outcome = await invoke(f.runDir)
  expect(f.coverageManifest).toBeNull()
  expect(JSON.stringify(outcome.manifest)).toContain('markdown')
  expect(JSON.stringify(outcome.manifest)).not.toContain('checkpoint-descriptions-')
})
it('v3 public reuse retains direct manifest projection without a v2 prose store', async () => {
  const source = await seedRun(), dest = await seedRun()
  const check = { id: 'check_00000001', display_id: 'CHK-1', action_kind: 'ui', oracle_kind: 'state', action: 'Open Sort', oracle: 'Sort appears', values: [] }
  const campaign = { id: 'campaign_00000001', display_id: 'CMP-1', priority: 'P0', risk_refs: [], fixture: 'RPT_Fixture_A', fixture_binding: 'bound', setup_ref: null,
    route: 'browser', status: 'pending', scenario_titles: ['Sort'], required_initial_state: [], state_mutations: [], reset_strategy: { kind: 'none', evidence_ref: null },
    idempotent: true, depends_on: [], must_run_in_order: false, master: { surface: 'Library-Report', mode: 'authoring', selection_reason: 'source surface', rejected_coordinates: [] }, canaries: [], checks: [check] }
  const contract = { execution_contract_schema_version: 1, browser_coverage_contract_version: 3, feature_id: 'BCIN-9999', plan_sha256: sha256Bytes(PLAN),
    knowledge_feedback: [], campaigns: [campaign], manual_gates: [], deferred_coverage: [], id_migrations: [] }
  for (const f of [source, dest]) {
    await rm(join(f.runDir, 'coverage_execution_manifest.json'))
    await writeFile(join(f.runDir, 'context/qa_execution_contract.json'), JSON.stringify(contract))
  }
  await saveState((await invoke(source.runDir)).result)
  const outcome = await invoke(dest.runDir, source.runDir)
  expect(outcome.result.task.stages.test_plan.status).toBe('completed')
  expect(outcome.result.task.scenarios[0].id).toBe('campaign_00000001:master')
  expect(outcome.manifest).toBeUndefined()
  await expect(access(join(dest.runDir, 'test_progress'))).rejects.toThrow()
  expect(JSON.parse(await readFile(join(dest.runDir, 'context/plan_reuse.json'), 'utf8')).copied).toEqual(['coverage_execution_manifest.json'])
})
