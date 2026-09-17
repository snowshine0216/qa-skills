// Stage 2.7 (test_objects_manifest) driver — S1.3 of
// docs/plans/qbt-object-manifest-continuation/s1-work-items.json. Drives the
// real handler against a temp run dir seeded from the bcin9446 shared fixture.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { runTestObjectManifest } from '../../lib/pipeline/testObjectManifestStage.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { installObjectsManifest, readObjectsManifest, replaceObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'
import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const scenarioBlock = (n, action, expected) => [
  `        - Scenario ${n} <P1>`, `            - ${action}`, `                - ${expected}`,
].join('\n')

// parseQaPlan numbers scenarios sequentially, so scenario-36 is the 36th block.
const QA_PLAN = ['QA Plan — BCIN-9446', '- Reports', '    - Prompted report',
  ...Array.from({ length: 36 }, (_, i) => (i === 35
    ? scenarioBlock(36, 'Edit a filter then Save', 'Stays saved after reopen')
    : scenarioBlock(i + 1, 'Open the report', 'Grid renders'))),
].join('\n') + '\n'

const READ_ONLY_PLAN = ['QA Plan — BCIN-9446', '- Reports', '    - Prompted report',
  ...Array.from({ length: 36 }, (_, i) => scenarioBlock(i + 1, 'Open the report', 'Grid renders')),
].join('\n') + '\n'

const withCompleted = (task, keys) => ({
  ...task,
  stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [key,
    keys.includes(key) ? { ...stage, status: 'completed', completed_at: '2026-09-16T00:00:00.000Z' } : stage])),
})

const withStatus = (task, key, status) => ({ ...task, stages: { ...task.stages, [key]: { ...task.stages[key], status } } })

const PREPARED = ['init', 'dependency_classification', 'profile_collection']

function stateFor(runDir, task) {
  return { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run: defaultRun('BCIN-9446') }
}

async function prepareRunDir(runDir, plan = QA_PLAN) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  await installObjectsManifest(runDir, readFixture('objects_aggregate.json'), { expectedFormat: 'missing' })
  writeFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), JSON.stringify(readFixture('inventory_reuse_manifest.json')))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), plan)
}

const cloneMintEvents = async (runDir) =>
  (await readEvents(runDir)).filter((event) => event.kind === 'exclusive_clones_minted')

const withPendingManifest = (state) => ({
  ...state,
  task: {
    ...state.task,
    stages: {
      ...state.task.stages,
      test_objects_manifest: { ...state.task.stages.test_objects_manifest, status: 'pending' },
    },
  },
})

describe('runTestObjectManifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-tom-stage-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('writes test_objects_manifest json and md from a canonical objects store and writes no decisions file', async () => {
    await prepareRunDir(runDir)
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), PREPARED)

    const result = await runTestObjectManifest(stateFor(runDir, task), { runDir })

    const jsonPath = join(runDir, 'test_objects_manifest.json')
    const mdPath = join(runDir, 'test_objects_manifest.md')
    expect(existsSync(jsonPath)).toBe(true)
    expect(existsSync(mdPath)).toBe(true)
    expect(existsSync(join(runDir, 'test_objects_decisions.json'))).toBe(false)

    const manifest = JSON.parse(readFileSync(jsonPath, 'utf8'))
    expect(manifest.rows).toHaveLength(27)
    expect(manifest.run_id).toBe('BCIN-9446')
    expect(readFileSync(mdPath, 'utf8')).toContain('RPT_NormalObjectPrompt')

    const stage = result.task.stages.test_objects_manifest
    expect(stage.status).toBe('completed')
    // finishStage spreads stageDetails into the stage entry itself.
    expect(stage).toMatchObject({ rows: 27, unresolved: 0 })
    expect(typeof stage.mutating).toBe('number')

    const mtimes = [statSync(jsonPath).mtimeMs, statSync(mdPath).mtimeMs]
    const again = await runTestObjectManifest(result, { runDir })
    expect(again).toBe(result)
    expect([statSync(jsonPath).mtimeMs, statSync(mdPath).mtimeMs]).toEqual(mtimes)
  })

  it('skips with a recorded reason when no objects store exists', async () => {
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), PREPARED)

    const result = await runTestObjectManifest(stateFor(runDir, task), { runDir })

    expect(result.task.stages.test_objects_manifest.status).toBe('skipped')
    expect(result.task.stages.test_objects_manifest.skipped_reason).toBe('objects_to_create not found')
    expect(existsSync(join(runDir, 'test_objects_manifest.json'))).toBe(false)
  })

  it('skips with downstream_stage_started when user_plan_approval is already completed', async () => {
    await prepareRunDir(runDir)
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), [...PREPARED, 'test_plan', 'review', 'user_plan_approval'])

    const result = await runTestObjectManifest(stateFor(runDir, task), { runDir })

    expect(result.task.stages.test_objects_manifest.status).toBe('skipped')
    expect(result.task.stages.test_objects_manifest.skipped_reason).toBe('downstream_stage_started')
    expect(existsSync(join(runDir, 'test_objects_manifest.json'))).toBe(false)
  })

  it('skips with downstream_stage_started when object_creation is no longer pending', async () => {
    await prepareRunDir(runDir)
    const task = withStatus(withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), PREPARED), 'object_creation', 'in_progress')

    const result = await runTestObjectManifest(stateFor(runDir, task), { runDir })

    expect(result.task.stages.test_objects_manifest.skipped_reason).toBe('downstream_stage_started')
  })

  it('is a no-op when the stage is already completed', async () => {
    await prepareRunDir(runDir)
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), [...PREPARED, 'test_objects_manifest'])
    const state = stateFor(runDir, task)

    const result = await runTestObjectManifest(state, { runDir })

    expect(result).toBe(state)
    expect(existsSync(join(runDir, 'test_objects_manifest.json'))).toBe(false)
  })

  it('runTestObjectManifest applies exclusive clones to the objects store once, records exclusive_clones_minted, and is idempotent on re-run', async () => {
    await prepareRunDir(runDir)
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), PREPARED)

    const result = await runTestObjectManifest(stateFor(runDir, task), { runDir })

    const stored = await readObjectsManifest(runDir)
    const clones = stored.strategy_objects.filter((entry) => entry.source === 'clone')
    expect(clones.map((entry) => entry.name)).toEqual(['RPT_NormalObjectPrompt__x36'])
    const manifest = JSON.parse(readFileSync(join(runDir, 'test_objects_manifest.json'), 'utf8'))
    expect(manifest.rows).toHaveLength(27)
    const minted = await cloneMintEvents(runDir)
    expect(minted).toHaveLength(1)
    expect(minted[0]).toMatchObject({
      kind: 'exclusive_clones_minted',
      stage: 'test_objects_manifest',
      attempt: 1,
      minted: ['RPT_NormalObjectPrompt__x36'],
    })
    expect(minted[0].id).toMatch(/^[0-9a-f]{64}$/)
    expect(minted[0].rewritten_bindings).toBeGreaterThan(0)

    const snapshot = JSON.stringify(stored)
    await runTestObjectManifest(withPendingManifest(result), { runDir })
    expect(JSON.stringify(await readObjectsManifest(runDir))).toBe(snapshot)
    expect(await cloneMintEvents(runDir)).toHaveLength(1)
  })

  it('runTestObjectManifest leaves an aggregate without mutating binders byte-identical and records no event', async () => {
    await prepareRunDir(runDir, READ_ONLY_PLAN)
    const before = JSON.stringify(await readObjectsManifest(runDir))
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), PREPARED)

    await runTestObjectManifest(stateFor(runDir, task), { runDir })

    expect(JSON.stringify(await readObjectsManifest(runDir))).toBe(before)
    expect(await cloneMintEvents(runDir)).toEqual([])
  })

  it('runTestObjectManifest skips clone application on a legacy objects_to_create.json with CLONE_APPLY_SKIPPED_LEGACY_LAYOUT', async () => {
    mkdirSync(join(runDir, 'context'), { recursive: true })
    await replaceObjectsManifest(runDir, readFixture('objects_aggregate.json'))
    writeFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), JSON.stringify(readFixture('inventory_reuse_manifest.json')))
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), QA_PLAN)
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), PREPARED)

    const result = await runTestObjectManifest(stateFor(runDir, task), { runDir })

    expect(result.task.stages.test_objects_manifest.status).toBe('completed')
    const manifest = JSON.parse(readFileSync(join(runDir, 'test_objects_manifest.json'), 'utf8'))
    expect(manifest.warnings).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'CLONE_APPLY_SKIPPED_LEGACY_LAYOUT' }),
    ]))
    expect(manifest.rows.filter((row) => row.kind === 'clone')).toEqual([])
    expect((await readObjectsManifest(runDir)).strategy_objects.some((entry) => entry.source === 'clone')).toBe(false)
    expect(await cloneMintEvents(runDir)).toEqual([])
  })

  it('runTestObjectManifest defers the clone owned by a scenario outside task.flags.scenario_filter and records it on the exclusive_clones_minted event', async () => {
    await prepareRunDir(runDir)
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {
      scenario_filter: 'scenario-01--Library-Report--consumption',
    }), PREPARED)

    const result = await runTestObjectManifest(stateFor(runDir, task), { runDir })

    const stored = await readObjectsManifest(runDir)
    const clone = stored.strategy_objects.find((entry) => entry.name === 'RPT_NormalObjectPrompt__x36')
    expect(clone.status).toBe('out_of_scope')
    expect(clone.created).toBe(false)
    expect(clone.status_reason).toMatchObject({ code: 'EXECUTION_SCOPE_DEFERRED' })
    const manifest = JSON.parse(readFileSync(join(runDir, 'test_objects_manifest.json'), 'utf8'))
    expect(manifest.rows.find((row) => row.alias === 'RPT_NormalObjectPrompt__x36').scope).toBe('deferred')
    expect(manifest.scope.deferred_aliases).toEqual(['RPT_NormalObjectPrompt__x36'])
    const minted = await cloneMintEvents(runDir)
    expect(minted).toHaveLength(1)
    expect(minted[0].deferred).toEqual(['RPT_NormalObjectPrompt__x36'])
    expect(result.task.stages.test_objects_manifest.deferred).toBe(1)
  })

  it('runTestObjectManifest without a scenario_filter defers nothing and keeps the store byte-identical', async () => {
    await prepareRunDir(runDir)
    const cloneOnly = applyExclusiveClones({
      aggregate: readFixture('objects_aggregate.json'),
      scenarios: parseQaPlan(QA_PLAN).scenarios,
      buildCreationSteps: buildCloneCreationSteps,
    }).aggregate
    const task = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, {}), PREPARED)

    await runTestObjectManifest(stateFor(runDir, task), { runDir })

    expect(canonicalLeanJson(await readObjectsManifest(runDir))).toBe(canonicalLeanJson(cloneOnly))
    const minted = await cloneMintEvents(runDir)
    expect(minted).toHaveLength(1)
    expect(minted[0].deferred).toEqual([])
    const manifest = JSON.parse(readFileSync(join(runDir, 'test_objects_manifest.json'), 'utf8'))
    expect(manifest.rows.every((row) => row.scope === 'selected')).toBe(true)
    expect(manifest.scope.scenario_ids).toBeNull()
    expect(manifest.scope.deferred_aliases).toEqual([])
  })
})
