import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runObjectCreation } from '../lib/object-provisioning/objectCreationStage.mjs'
import { defaultTask, saveState } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { installObjectsManifest, replaceObjectsManifest, readObjectsManifest as repoReadObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'
import { seedStrategyTestRun } from './helpers/strategyTestRun.mjs'

const stageOpts = (runDir) => ({
  runDir,
  authenticateObjectSessions: async () => [],
  closeObjectSessionBeforeRetry: async () => ({ ok: true, gone: true }),
  closeObjectSessions: async () => [],
})

let tmpDir
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'runS-'))
  mkdirSync(join(tmpDir, 'context'))
})
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

function makeState(task, run) {
  const taskPath = join(tmpDir, 'task.json')
  const runPath = join(tmpDir, 'run.json')
  writeFileSync(taskPath, JSON.stringify(task))
  writeFileSync(runPath, JSON.stringify(run))
  return { task, run, taskPath, runPath, runDir: tmpDir }
}

describe('runObjectCreation — snapshot merge', () => {
  it('fills env_info on strategy objects from profiles_snapshot.json', async () => {
    const snapshot = {
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/', supporting_objects: [],
        },
      },
    }
    writeFileSync(join(tmpDir, 'profiles_snapshot.json'), JSON.stringify(snapshot))

    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'A', object_type: 'dashboard', creation_profile: 'p1', scenarios: ['s1'], env_info: {}, created: false },
      ],
    }
    // Task 8c: Task 8 activated the canonical objects_to_create/ directory
    // store for all new runs — seed through it rather than the legacy
    // monolith, matching what a real run's Stage 3.5 now sees.
    await installObjectsManifest(tmpDir, objects, { expectedFormat: 'missing' })
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    let task = defaultTask('R', '/plan.md', null, {})
    task = { ...task, stages: { ...task.stages, profile_collection: { ...task.stages.profile_collection, status: 'completed' }, object_creation: { ...task.stages.object_creation, status: 'pending' } } }
    const run = { ...defaultRun('R'), strategy_test_run_dir: seedStrategyTestRun(join(tmpDir, '.strategy-test-run'), { runId: 'R' }) }
    const state = makeState(task, run)
    await saveState(state)

    await expect(runObjectCreation(state, stageOpts(tmpDir)))
      .rejects.toMatchObject({ type: 'SpawnSignal' })

    const updatedObjects = await repoReadObjectsManifest(tmpDir)
    expect(updatedObjects.strategy_objects[0].env_info).toMatchObject({
      role: 'library', project: 'P', target_path: '/x/', url: 'https://x',
    })
  })

  it('applies creation_profile_overrides on top of snapshot values', async () => {
    const snapshot = {
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/base/', supporting_objects: [],
        },
      },
    }
    writeFileSync(join(tmpDir, 'profiles_snapshot.json'), JSON.stringify(snapshot))

    const objects = {
      standalone_files: [],
      strategy_objects: [
        {
          name: 'A', object_type: 'dashboard', creation_profile: 'p1',
          creation_profile_overrides: { target_path: '/override/' },
          scenarios: ['s1'], env_info: {}, created: false,
        },
      ],
    }
    // Task 8c: seed through the canonical store (Task 8's default), not the
    // legacy monolith.
    await installObjectsManifest(tmpDir, objects, { expectedFormat: 'missing' })
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    let task = defaultTask('R', '/plan.md', null, {})
    task = { ...task, stages: { ...task.stages, profile_collection: { ...task.stages.profile_collection, status: 'completed' }, object_creation: { ...task.stages.object_creation, status: 'pending' } } }
    const run = { ...defaultRun('R'), strategy_test_run_dir: seedStrategyTestRun(join(tmpDir, '.strategy-test-run'), { runId: 'R' }) }
    const state = makeState(task, run)
    await saveState(state)

    await expect(runObjectCreation(state, stageOpts(tmpDir)))
      .rejects.toMatchObject({ type: 'SpawnSignal' })

    const updated = await repoReadObjectsManifest(tmpDir)
    expect(updated.strategy_objects[0].env_info.target_path).toBe('/override/')
  })

  // Task 8c (gap-fix): extractProfilesNeeded synthesizes a 'default' profile
  // for any strategy object lacking creation_profile, so profiles_snapshot.json
  // exists for every run with >=1 strategy object, and the pre-8c Stage 3.5
  // merge fired (mergedObjs.length>0 === strategyObjs.length>0) whenever
  // strategy_objects was non-empty. Net: EVERY canonical non-matrix run with
  // >=1 object to create hit the raw legacy writer and threw
  // OBJECTS_LAYOUT_AMBIGUOUS before ever reaching dispatch. This is the
  // canonical-run proof the merge now succeeds instead.
  it('CANONICAL run: merges env_info without throwing, lands in the canonical store, writes no legacy monolith', async () => {
    const snapshot = {
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/', supporting_objects: [],
        },
      },
    }
    writeFileSync(join(tmpDir, 'profiles_snapshot.json'), JSON.stringify(snapshot))

    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'A', object_type: 'dashboard', creation_profile: 'p1', scenarios: ['s1'], env_info: {}, created: false },
      ],
    }
    await installObjectsManifest(tmpDir, objects, { expectedFormat: 'missing' })
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    let task = defaultTask('R', '/plan.md', null, {})
    task = { ...task, stages: { ...task.stages, profile_collection: { ...task.stages.profile_collection, status: 'completed' }, object_creation: { ...task.stages.object_creation, status: 'pending' } } }
    const run = { ...defaultRun('R'), strategy_test_run_dir: seedStrategyTestRun(join(tmpDir, '.strategy-test-run'), { runId: 'R' }) }
    const state = makeState(task, run)
    await saveState(state)

    await expect(runObjectCreation(state, stageOpts(tmpDir)))
      .rejects.toMatchObject({ type: 'SpawnSignal' })

    expect(existsSync(join(tmpDir, 'objects_to_create.json'))).toBe(false) // never wrote a legacy monolith
    const updatedObjects = await repoReadObjectsManifest(tmpDir)
    expect(updatedObjects.strategy_objects[0].env_info).toMatchObject({
      role: 'library', project: 'P', target_path: '/x/', url: 'https://x',
    })
  })

  // Task 8c: a legacy run whose merge is a genuine no-op (no strategy object
  // resolves to a known profile in the snapshot) must pass Stage 3.5 cleanly
  // — nothing needs to change, so nothing should be attempted, so the legacy
  // monolith must stay untouched and readable.
  it('LEGACY run: a no-op merge (no matching profile) passes Stage 3.5 without OBJECTS_MIGRATION_REQUIRED', async () => {
    const snapshot = { version: 1, default_profile: 'p1', profiles: {} } // no profiles registered
    writeFileSync(join(tmpDir, 'profiles_snapshot.json'), JSON.stringify(snapshot))

    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'A', object_type: 'dashboard', creation_profile: 'p1', scenarios: ['s1'], env_info: {}, created: false },
      ],
    }
    await replaceObjectsManifest(tmpDir, objects)
    const beforeBytes = readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8')
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    let task = defaultTask('R', '/plan.md', null, {})
    task = { ...task, stages: { ...task.stages, profile_collection: { ...task.stages.profile_collection, status: 'completed' }, object_creation: { ...task.stages.object_creation, status: 'pending' } } }
    const run = { ...defaultRun('R'), strategy_test_run_dir: seedStrategyTestRun(join(tmpDir, '.strategy-test-run'), { runId: 'R' }) }
    const state = makeState(task, run)
    await saveState(state)

    await expect(runObjectCreation(state, stageOpts(tmpDir)))
      .rejects.toMatchObject({ type: 'SpawnSignal' }) // reaches dispatch, not blocked by the merge

    expect(readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8')).toBe(beforeBytes) // untouched
  })

  // Task 8c: a legacy run that genuinely needs the merge (a real profile
  // resolves and would change env_info) must fail closed — "Any workflow
  // that would mutate a legacy artifact must require explicit migration"
  // (plan-shared-context.md Global Constraints) — rather than silently
  // writing the legacy monolith as it did before this task.
  it('LEGACY run: a genuine merge surfaces OBJECTS_MIGRATION_REQUIRED and leaves the monolith untouched', async () => {
    const snapshot = {
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/', supporting_objects: [],
        },
      },
    }
    writeFileSync(join(tmpDir, 'profiles_snapshot.json'), JSON.stringify(snapshot))

    const objects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'A', object_type: 'dashboard', creation_profile: 'p1', scenarios: ['s1'], env_info: {}, created: false },
      ],
    }
    await replaceObjectsManifest(tmpDir, objects)
    const beforeBytes = readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8')
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    let task = defaultTask('R', '/plan.md', null, {})
    task = { ...task, stages: { ...task.stages, profile_collection: { ...task.stages.profile_collection, status: 'completed' }, object_creation: { ...task.stages.object_creation, status: 'pending' } } }
    const run = { ...defaultRun('R'), strategy_test_run_dir: seedStrategyTestRun(join(tmpDir, '.strategy-test-run'), { runId: 'R' }) }
    const state = makeState(task, run)
    await saveState(state)

    await expect(runObjectCreation(state, stageOpts(tmpDir)))
      .rejects.toMatchObject({ code: 'OBJECTS_MIGRATION_REQUIRED' })

    expect(readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8')).toBe(beforeBytes) // untouched
  })
})
