import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { runProfileCollection } from '../lib/runStage.mjs'
import { defaultTask, defaultRun, saveState } from '../lib/workflowState.mjs'

let tmpDir
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'runStageProf-'))
  mkdirSync(join(tmpDir, 'context'))
})
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

function setupRun({ objects, registryPath }) {
  let task = defaultTask('R', '/plan.md', null, {})
  task = { ...task, stages: { ...task.stages, dependency_classification: { ...task.stages.dependency_classification, status: 'completed' } } }
  const run = defaultRun('R')
  writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify(objects))
  writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))
  // Write task.json and run.json so saveState inside the handler can persist state
  const taskPath = join(tmpDir, 'task.json')
  const runPath = join(tmpDir, 'run.json')
  writeFileSync(taskPath, JSON.stringify(task))
  writeFileSync(runPath, JSON.stringify(run))
  const state = { taskPath, runPath, task, run, runDir: tmpDir }
  return { task, run, state, opts: { runDir: tmpDir, registryPath, cliDefault: null, flagOverrides: {}, supportingOverrides: {}, runtimeProfiles: {} } }
}

// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
describe.skip('runProfileCollection — manifest emission', () => {
  it('emits spawn_manifest_profiles.json when registry is empty and prompts are needed', async () => {
    const { state, opts } = setupRun({
      objects: { strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }], standalone_files: [] },
      registryPath: join(tmpDir, 'registry.json'),
    })
    await expect(runProfileCollection(state, opts)).rejects.toMatchObject({ type: 'SpawnSignal' })
    const path = join(tmpDir, 'spawn_manifest_profiles.json')
    expect(existsSync(path)).toBe(true)
    const manifest = JSON.parse(readFileSync(path, 'utf8'))
    expect(manifest.type).toBe('profile_collection')
    expect(manifest.profiles.length).toBe(1)
    expect(manifest.profiles[0].name).toBe('p1')
    expect(manifest.profiles[0].missing.length).toBeGreaterThan(0)
  })
})

describe('runProfileCollection — auto-complete path', () => {
  it('writes profiles_snapshot.json and marks completed when registry has everything', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    writeFileSync(registryPath, JSON.stringify({
      version: 1,
      default_profile: 'p1',
      profiles: {
        p1: {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/',
        },
      },
    }))

    const { task, run, state, opts } = setupRun({
      objects: { strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }], standalone_files: [] },
      registryPath,
    })
    await saveState(state)
    const result = await runProfileCollection(state, opts)

    expect(existsSync(join(tmpDir, 'profiles_snapshot.json'))).toBe(true)
    expect(result.task.stages.profile_collection.status).toBe('completed')
    const snapshot = JSON.parse(readFileSync(join(tmpDir, 'profiles_snapshot.json'), 'utf8'))
    expect(snapshot.profiles.p1.role).toBe('library')
  })
})

describe('runProfileCollection — skip-confirm', () => {
  it('errors with a clear list of missing fields under skip-confirm', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    const { task, run, state, opts } = setupRun({
      objects: { strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }], standalone_files: [] },
      registryPath,
    })
    const taskWithSkipConfirm = { ...task, flags: { ...(task.flags || {}), skip_confirm: true } }
    await saveState(state)
    await expect(runProfileCollection({ task: taskWithSkipConfirm, run, runDir: tmpDir, taskPath: state.taskPath, runPath: state.runPath }, opts))
      .rejects.toThrow(/profile_collection.*missing.*p1/i)
  })
})

describe('runProfileCollection — end-to-end wiring', () => {
  it('honors cliDefault from opts when registry has no default_profile', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    writeFileSync(registryPath, JSON.stringify({
      version: 1,
      default_profile: null,
      profiles: {
        'chosen-one': {
          role: 'library', url: 'https://x', username: 'u', password: 'p',
          project: 'P', target_path: '/x/',
        },
      },
    }))

    const objects = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }], standalone_files: [] }
    const { task, run, state, opts } = setupRun({ objects, registryPath })
    opts.cliDefault = 'chosen-one'
    await saveState({ task, run, taskPath: state.taskPath, runPath: state.runPath })

    const result = await runProfileCollection({ task, run, runDir: tmpDir, taskPath: state.taskPath, runPath: state.runPath }, opts)
    expect(result.task.stages.profile_collection.status).toBe('completed')
    const snapshot = JSON.parse(readFileSync(join(tmpDir, 'profiles_snapshot.json'), 'utf8'))
    expect(snapshot.profiles['chosen-one']).toBeDefined()
  })
})

describe('runProfileCollection — empty objects', () => {
  it('skips the stage when there are no strategy objects', async () => {
    const { task, run, opts } = setupRun({
      objects: { strategy_objects: [], standalone_files: [] },
      registryPath: join(tmpDir, 'registry.json'),
    })
    await saveState({ task, run, runDir: tmpDir, taskPath: join(tmpDir, 'task.json'), runPath: join(tmpDir, 'run.json') })
    const result = await runProfileCollection({ task, run, runDir: tmpDir, taskPath: join(tmpDir, 'task.json'), runPath: join(tmpDir, 'run.json') }, opts)
    expect(result.task.stages.profile_collection.status).toBe('skipped')
  })
})

// TODO(per-unit-rework Phase 4): re-enable after runStage.mjs is rewired
describe.skip('runStage subprocess — profile_collection', () => {
  it('emits SPAWN_MANIFEST on stdout and exits 0 when prompting is needed', () => {
    const registryPath = join(tmpDir, 'registry.json')
    writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify({
      strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }],
      standalone_files: [],
    }))
    writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))

    const result = spawnSync(
      process.execPath,
      [
        'skills/qa-browser-test/scripts/lib/runStage.mjs',
        'run-stage', 'profile_collection',
        '--run-dir', tmpDir,
        '--registry', registryPath,
      ],
      { cwd: process.cwd(), encoding: 'utf8' },
    )
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
    expect(existsSync(join(tmpDir, 'spawn_manifest_profiles.json'))).toBe(true)
  })
})
