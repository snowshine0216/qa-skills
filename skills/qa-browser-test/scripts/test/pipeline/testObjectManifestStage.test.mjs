// Stage 2.7 (test_objects_manifest) driver — S1.3 of
// docs/plans/qbt-object-manifest-continuation/s1-work-items.json. Drives the
// real handler against a temp run dir seeded from the bcin9446 shared fixture.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { runTestObjectManifest } from '../../lib/pipeline/testObjectManifestStage.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'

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

async function prepareRunDir(runDir) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  await installObjectsManifest(runDir, readFixture('objects_aggregate.json'), { expectedFormat: 'missing' })
  writeFileSync(join(runDir, 'context', 'inventory_reuse_manifest.json'), JSON.stringify(readFixture('inventory_reuse_manifest.json')))
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), QA_PLAN)
}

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
    expect(manifest.rows).toHaveLength(26)
    expect(manifest.run_id).toBe('BCIN-9446')
    expect(readFileSync(mdPath, 'utf8')).toContain('RPT_NormalObjectPrompt')

    const stage = result.task.stages.test_objects_manifest
    expect(stage.status).toBe('completed')
    // finishStage spreads stageDetails into the stage entry itself.
    expect(stage).toMatchObject({ rows: 26, unresolved: 0 })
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
})
