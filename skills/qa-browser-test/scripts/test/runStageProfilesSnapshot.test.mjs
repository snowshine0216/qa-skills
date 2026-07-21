import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runObjectCreation } from '../lib/pipeline/runStage.mjs'
import { defaultTask, defaultRun, saveState } from '../lib/run-context/workflowState.mjs'

let tmpDir
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'runStageSnap-'))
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
    writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify(objects))
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    let task = defaultTask('R', '/plan.md', null, {})
    task = { ...task, stages: { ...task.stages, profile_collection: { ...task.stages.profile_collection, status: 'completed' }, object_creation: { ...task.stages.object_creation, status: 'pending' } } }
    const run = { ...defaultRun('R'), strategy_test_run_dir: '/tmp/st-stub' }
    const state = makeState(task, run)
    await saveState(state)

    await expect(runObjectCreation(state, { runDir: tmpDir }))
      .rejects.toMatchObject({ type: 'SpawnSignal' })

    const updatedObjects = JSON.parse(readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8'))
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
    writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify(objects))
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    let task = defaultTask('R', '/plan.md', null, {})
    task = { ...task, stages: { ...task.stages, profile_collection: { ...task.stages.profile_collection, status: 'completed' }, object_creation: { ...task.stages.object_creation, status: 'pending' } } }
    const run = { ...defaultRun('R'), strategy_test_run_dir: '/tmp/st-stub' }
    const state = makeState(task, run)
    await saveState(state)

    await expect(runObjectCreation(state, { runDir: tmpDir }))
      .rejects.toMatchObject({ type: 'SpawnSignal' })

    const updated = JSON.parse(readFileSync(join(tmpDir, 'objects_to_create.json'), 'utf8'))
    expect(updated.strategy_objects[0].env_info.target_path).toBe('/override/')
  })
})
