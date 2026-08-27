import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { runResetDependencyClassificationCli } from '../../lib/coverage-contract/v3AdminCli.mjs'
import { canonicalObjectsDirectory } from '../../lib/object-provisioning/objectsRecovery.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../../lib/pipeline/runStage.mjs')

function run(args) {
  return spawnResilient(process.execPath, [RUNSTAGE, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
}

describe('runResetDependencyClassificationCli', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'reset-depcls-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('resets exactly dependency_classification to pending, all other stages unchanged', async () => {
    // Setup: create a task with dependency_classification and other stages in various states
    const task = {
      ...defaultTask('R1', '/path/to/plan.md', null, {}),
      status: 'in_progress',
      stages: {
        init: { status: 'completed', started_at: '2026-07-27T00:00:00Z', completed_at: '2026-07-27T00:01:00Z' },
        dependency_classification: { status: 'completed', started_at: '2026-07-27T00:01:00Z', completed_at: '2026-07-27T00:02:00Z' },
        profile_collection: { status: 'pending', started_at: null, completed_at: null },
        test_plan: { status: 'in_progress', started_at: '2026-07-27T00:03:00Z', completed_at: null },
        review: { status: 'pending', started_at: null, completed_at: null },
        user_plan_approval: { status: 'pending', started_at: null, completed_at: null },
        object_creation: { status: 'pending', started_at: null, completed_at: null },
        execution: { status: 'pending', started_at: null, completed_at: null },
        knowledge_save: { status: 'pending', started_at: null, completed_at: null },
        final_report: { status: 'pending', started_at: null, completed_at: null },
      },
    }
    const run = { run_id: 'R1', strategy_test_run_dir: '/st', started_at: '2026-07-27T00:00:00Z' }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

    // Call the CLI function
    await runResetDependencyClassificationCli({ runDir })

    // Read back the updated task
    const updated = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))

    // Assert: dependency_classification is reset to pending
    expect(updated.stages.dependency_classification.status).toBe('pending')
    expect(updated.stages.dependency_classification.started_at).toBeNull()
    expect(updated.stages.dependency_classification.completed_at).toBeNull()

    // Assert: every other stage is byte-identical before and after
    expect(updated.stages.init).toEqual(task.stages.init)
    expect(updated.stages.profile_collection).toEqual(task.stages.profile_collection)
    expect(updated.stages.test_plan).toEqual(task.stages.test_plan)
    expect(updated.stages.review).toEqual(task.stages.review)
    expect(updated.stages.user_plan_approval).toEqual(task.stages.user_plan_approval)
    expect(updated.stages.object_creation).toEqual(task.stages.object_creation)
    expect(updated.stages.execution).toEqual(task.stages.execution)
    expect(updated.stages.knowledge_save).toEqual(task.stages.knowledge_save)
    expect(updated.stages.final_report).toEqual(task.stages.final_report)
  })

  it('running twice is idempotent — second call also resets to pending with no error', async () => {
    // Setup: create a task with dependency_classification completed
    const task = {
      ...defaultTask('R2', '/path/to/plan.md', null, {}),
      status: 'in_progress',
      stages: {
        ...defaultTask('R2', '/path/to/plan.md', null, {}).stages,
        dependency_classification: { status: 'completed', started_at: '2026-07-27T00:01:00Z', completed_at: '2026-07-27T00:02:00Z' },
      },
    }
    const run = { run_id: 'R2', strategy_test_run_dir: '/st', started_at: '2026-07-27T00:00:00Z' }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(run))

    // First call
    await runResetDependencyClassificationCli({ runDir })
    const afterFirst = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))

    // Second call
    await runResetDependencyClassificationCli({ runDir })
    const afterSecond = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))

    // Assert: both resets result in pending
    expect(afterFirst.stages.dependency_classification.status).toBe('pending')
    expect(afterSecond.stages.dependency_classification.status).toBe('pending')

    // Assert: all other stages remain the same between calls
    // (updated_at will differ due to timestamp refresh, but all other fields should match)
    const { updated_at: firstTime, ...firstWithoutTime } = afterFirst
    const { updated_at: secondTime, ...secondWithoutTime } = afterSecond
    expect(firstWithoutTime).toEqual(secondWithoutTime)
  })

  it('subprocess/CLI-boundary test: dispatch wiring reaches the new function', { timeout: 45000 }, () => {
    // Setup: create a task with dependency_classification completed
    const task = {
      ...defaultTask('R3', '/path/to/plan.md', null, {}),
      status: 'in_progress',
      stages: {
        ...defaultTask('R3', '/path/to/plan.md', null, {}).stages,
        dependency_classification: { status: 'completed', started_at: '2026-07-27T00:01:00Z', completed_at: '2026-07-27T00:02:00Z' },
      },
    }
    const runObj = { run_id: 'R3', strategy_test_run_dir: '/st', started_at: '2026-07-27T00:00:00Z' }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(runObj))

    // Run via CLI: runStage.mjs reset-dependency-classification <runDir>
    const result = run(['reset-dependency-classification', runDir])

    // Assert: exit code is 0
    expect(result.status).toBe(0)

    // Assert: stdout contains confirmation message
    expect(result.stdout).toMatch(/[Rr]eset.*dependency_classification.*pending/i)

    // Assert: task.json was actually updated
    const updated = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(updated.stages.dependency_classification.status).toBe('pending')
  })

  it('Task 9 Fix A: confirmation output names the canonical objects directory and warns Stage 2 will refuse to overwrite it', { timeout: 45000 }, () => {
    const task = {
      ...defaultTask('R4', '/path/to/plan.md', null, {}),
      status: 'in_progress',
      stages: {
        ...defaultTask('R4', '/path/to/plan.md', null, {}).stages,
        dependency_classification: { status: 'completed', started_at: '2026-07-27T00:01:00Z', completed_at: '2026-07-27T00:02:00Z' },
      },
    }
    const runObj = { run_id: 'R4', strategy_test_run_dir: '/st', started_at: '2026-07-27T00:00:00Z' }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify(runObj))

    const result = run(['reset-dependency-classification', runDir])
    expect(result.status).toBe(0)

    // Same confirmation output, not a separate stdout.write call: names the exact
    // canonical directory (via canonicalObjectsDirectory, so it can never drift from the
    // real dirname) and tells the operator Stage 2 will refuse to overwrite it as-is.
    const objectsDir = canonicalObjectsDirectory(runDir)
    expect(result.stdout).toContain(objectsDir)
    expect(result.stdout).toMatch(/left (in place|untouched)/i)
    expect(result.stdout).toContain('OBJECTS_ALREADY_EXISTS')
  })
})
