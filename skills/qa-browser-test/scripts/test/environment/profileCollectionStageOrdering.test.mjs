// Characterization: the ORDER of the guards inside
// environment/profileCollectionStage.mjs's runProfileCollection, and the guards no
// other suite constructs the discriminating state for.
//
// Written BEFORE that function was decomposed and confirmed green against the
// pre-decomposition 72-line function, so it is evidence about behavior rather than a
// description of the post-split module layout.
//
// runStageProfiles.test.mjs already covers the four happy paths — manifest emission,
// auto-complete, the skip-confirm error, and the empty-objects skip. What it does NOT
// build state for is either resume guard, the runDefault precedence chain, the missing
// objects-manifest fallback, or which of two branches wins when both could fire.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runProfileCollection } from '../../lib/environment/profileCollectionStage.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

let tmpDir
beforeEach(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'profColOrder-'))
  mkdirSync(join(tmpDir, 'context'))
})
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

const SNAPSHOT = 'profiles_snapshot.json'
const SPAWN_MANIFEST = 'spawn_manifest_profiles.json'

/**
 * Mirrors runStageProfiles.test.mjs's setupRun, plus a stage-status knob. task.json and
 * run.json are on disk because the handler's own saveState writes through them.
 * `objects: null` deliberately writes NO objects_to_create.json.
 */
function setupRun({ objects, registryPath, status = 'pending', flags = {}, registry = null }) {
  const base = defaultTask('R', '/plan.md', null, flags)
  const task = {
    ...base,
    flags: { ...base.flags, ...flags },
    stages: {
      ...base.stages,
      dependency_classification: { ...base.stages.dependency_classification, status: 'completed' },
      profile_collection: { ...base.stages.profile_collection, status },
    },
  }
  const run = defaultRun('R')
  if (objects !== null) writeFileSync(join(tmpDir, 'objects_to_create.json'), JSON.stringify(objects))
  writeFileSync(join(tmpDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))
  if (registry) writeFileSync(registryPath, JSON.stringify(registry))
  const taskPath = join(tmpDir, 'task.json')
  const runPath = join(tmpDir, 'run.json')
  writeFileSync(taskPath, JSON.stringify(task))
  writeFileSync(runPath, JSON.stringify(run))
  return {
    state: { taskPath, runPath, task, run, runDir: tmpDir },
    opts: { runDir: tmpDir, registryPath, cliDefault: null, flagOverrides: {}, supportingOverrides: {}, runtimeProfiles: {} },
  }
}

const PROMPTING_OBJECT = { strategy_objects: [{ name: 'A', creation_profile: 'p1', scenarios: ['s1'] }], standalone_files: [] }

describe('runProfileCollection — guard order (characterization)', () => {
  // Q1: the completed short-circuit precedes EVERYTHING — no manifest is built, no
  // registry read, no snapshot written — and it returns the IDENTICAL state object.
  // Identity is the discriminator: every other exit builds a new one.
  it('Q1: a completed stage returns the identical state and touches no artifact', async () => {
    const { state, opts } = setupRun({
      objects: PROMPTING_OBJECT, registryPath: join(tmpDir, 'registry.json'), status: 'completed',
    })

    const result = await runProfileCollection(state, opts)

    expect(result).toBe(state)
    expect(existsSync(join(tmpDir, SPAWN_MANIFEST))).toBe(false)
    expect(existsSync(join(tmpDir, SNAPSHOT))).toBe(false)
  })

  // Q2: an in_progress stage whose snapshot already exists completes from that fact
  // alone. The objects manifest here WOULD otherwise force a prompt-and-spawn, so
  // reaching 'completed' proves the resume returned before the manifest was built.
  it('Q2: an in_progress stage with a snapshot completes without rebuilding the manifest', async () => {
    const { state, opts } = setupRun({
      objects: PROMPTING_OBJECT, registryPath: join(tmpDir, 'registry.json'), status: 'in_progress',
    })
    writeFileSync(join(tmpDir, SNAPSHOT), JSON.stringify({
      version: 1, default_profile: 'p1', profiles: { p1: { role: 'library', password: 'runtime-only' } },
    }))

    const result = await runProfileCollection(state, opts)

    expect(result.task.stages.profile_collection.status).toBe('completed')
    expect(existsSync(join(tmpDir, SPAWN_MANIFEST))).toBe(false)
    expect(JSON.parse(readFileSync(join(tmpDir, SNAPSHOT), 'utf8')).profiles.p1.password).toBeUndefined()
  })

  // Q3: the same in_progress stage WITHOUT the snapshot falls through to the normal
  // path rather than completing. The resume guard is the artifact, not the status —
  // which is why the status check alone cannot stand in for it.
  it('Q3: an in_progress stage with no snapshot falls through and re-dispatches', async () => {
    const { state, opts } = setupRun({
      objects: PROMPTING_OBJECT, registryPath: join(tmpDir, 'registry.json'), status: 'in_progress',
    })

    await expect(runProfileCollection(state, opts)).rejects.toMatchObject({ type: 'SpawnSignal' })
    expect(existsSync(join(tmpDir, SPAWN_MANIFEST))).toBe(true)
  })

  // Q3b: the resume is gated on the STATUS first and the artifact second. A PENDING
  // stage whose profiles_snapshot.json is left over from an earlier pass must still do
  // the work — it must not complete off a stale snapshot it never wrote this round.
  //
  // Found by probing, not by reading: disarming the status check left the whole suite
  // green, because every other case either returns earlier in the driver (completed) or
  // has no snapshot on disk (in_progress, pending). This is the only state that
  // discriminates it, and nothing built it.
  it('Q3b: a pending stage does not complete off a leftover snapshot', async () => {
    const { state, opts } = setupRun({
      objects: PROMPTING_OBJECT, registryPath: join(tmpDir, 'registry.json'), status: 'pending',
    })
    writeFileSync(join(tmpDir, SNAPSHOT), JSON.stringify({ version: 1, default_profile: 'stale', profiles: {} }))

    await expect(runProfileCollection(state, opts)).rejects.toMatchObject({ type: 'SpawnSignal' })
    expect(existsSync(join(tmpDir, SPAWN_MANIFEST))).toBe(true)
  })

  // Q4: a missing objects_to_create.json is treated as an empty manifest, not an
  // error — readObjectsManifest returns null and the `??` supplies the empty shape.
  // The stage then skips, which is the same outcome as an explicitly empty file.
  it('Q4: a missing objects manifest is treated as empty and skips the stage', async () => {
    const { state, opts } = setupRun({ objects: null, registryPath: join(tmpDir, 'registry.json') })

    const result = await runProfileCollection(state, opts)

    expect(result.task.stages.profile_collection.status).toBe('skipped')
    expect(result.task.stages.profile_collection.skipped_reason).toBe('no strategy objects require profiles')
  })

  // Q5: the empty-profiles skip is checked BEFORE the skip_confirm throw. A run with
  // no profiles to collect completes cleanly under --skip-confirm rather than failing
  // on a prompt it never needed — the two branches could both be reachable, and this
  // is which one wins.
  it('Q5: an empty profile set skips even under --skip-confirm', async () => {
    const { state, opts } = setupRun({
      objects: { strategy_objects: [], standalone_files: [] },
      registryPath: join(tmpDir, 'registry.json'),
      flags: { skip_confirm: true },
    })

    const result = await runProfileCollection(state, opts)

    expect(result.task.stages.profile_collection.status).toBe('skipped')
  })

  // Q6: the skip branch persists through saveState, so the skipped status survives the
  // process rather than living only in the returned object.
  it('Q6: the skip branch persists the skipped status to task.json', async () => {
    const { state, opts } = setupRun({
      objects: { strategy_objects: [], standalone_files: [] }, registryPath: join(tmpDir, 'registry.json'),
    })

    await runProfileCollection(state, opts)

    expect(JSON.parse(readFileSync(join(tmpDir, 'task.json'), 'utf8')).stages.profile_collection.status)
      .toBe('skipped')
  })

  // Q7: runDefault precedence is cliDefault > registry.default_profile > the first
  // profile's name. Each rung is exercised with the rungs above it absent, so the
  // ORDER is pinned rather than just the winning value.
  // A registry complete enough that nothing is missing, so the auto-complete branch is
  // reached rather than the prompt-and-spawn one. Field set mirrors
  // runStageProfiles.test.mjs's auto-complete fixture; an incomplete profile silently
  // routes to a SpawnSignal instead and the precedence below would never be exercised.
  const COMPLETE_PROFILE = {
    role: 'library', url: 'https://x', username: 'u', password: 'p', project: 'P', target_path: '/x/',
  }
  const FULL_REGISTRY = { version: 1, default_profile: 'from-registry', profiles: { p1: COMPLETE_PROFILE, 'from-registry': COMPLETE_PROFILE } }

  it('Q7a: opts.cliDefault outranks the registry default', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    const { state, opts } = setupRun({ objects: PROMPTING_OBJECT, registryPath, registry: FULL_REGISTRY })

    await runProfileCollection(state, { ...opts, cliDefault: 'from-cli' })

    expect(JSON.parse(readFileSync(join(tmpDir, SNAPSHOT), 'utf8')).default_profile).toBe('from-cli')
  })

  it('Q7b: with no cliDefault the registry default wins', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    const { state, opts } = setupRun({ objects: PROMPTING_OBJECT, registryPath, registry: FULL_REGISTRY })

    await runProfileCollection(state, opts)

    expect(JSON.parse(readFileSync(join(tmpDir, SNAPSHOT), 'utf8')).default_profile).toBe('from-registry')
  })

  it('Q7c: with neither, the first profile\'s own name is used', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    const { state, opts } = setupRun({
      objects: PROMPTING_OBJECT, registryPath, registry: { ...FULL_REGISTRY, default_profile: null },
    })

    await runProfileCollection(state, opts)

    expect(JSON.parse(readFileSync(join(tmpDir, SNAPSHOT), 'utf8')).default_profile).toBe('p1')
  })

  // Q8: the auto-complete branch persists too, and writes the snapshot BEFORE marking
  // the stage complete — a resume that finds 'completed' must never be the first thing
  // to look for a snapshot that was never written.
  it('Q8: auto-complete writes the snapshot and persists completion together', async () => {
    const registryPath = join(tmpDir, 'registry.json')
    const { state, opts } = setupRun({ objects: PROMPTING_OBJECT, registryPath, registry: FULL_REGISTRY })

    const result = await runProfileCollection(state, opts)

    expect(existsSync(join(tmpDir, SNAPSHOT))).toBe(true)
    expect(result.task.stages.profile_collection.status).toBe('completed')
    expect(JSON.parse(readFileSync(join(tmpDir, 'task.json'), 'utf8')).stages.profile_collection.status)
      .toBe('completed')
  })
})
