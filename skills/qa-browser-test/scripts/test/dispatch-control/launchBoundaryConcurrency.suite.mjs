import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { advanceDispatchPoolOnDisk } from '../../lib/dispatch-control/advanceDispatchPoolCli.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { runObjectCreation } from '../../lib/object-provisioning/objectCreationStage.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import {
  underDispatchAdvanceLock, withDispatchAdvanceLock,
} from '../../lib/dispatch-control/dispatchAdvanceLock.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const empty = () => ({ commits: [], retries: [], exhausted: [], active: [], termination_required: [] })
const required = () => ({ termination_required: [{ status: 'termination_required',
  identity: { kind: 'object', unit_id: 'Obj-A', generation: 1 } }] })

function heldCli(runDir) {
  let releaseResume
  let enteredResume
  const entered = new Promise((resolve) => { enteredResume = resolve })
  const release = new Promise((resolve) => { releaseResume = resolve })
  const cli = advanceDispatchPoolOnDisk({
    runDir,
    advanceObjectLifecycle: async () => ({ ...empty(), retries: ['Obj-A'] }),
    advanceV3Lifecycle: async () => empty(),
    advanceClassicLifecycle: async () => empty(),
    resumeStagePools: async () => {
      enteredResume()
      await release
      return { handled: true, manifest_path: 'replacement.json' }
    },
  })
  return { cli, entered, release: releaseResume }
}

describe('launch boundary dispatch-advance claim', () => {
  it('never steals an expired dispatch lease while its recorded owner pid is alive', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'dispatch-live-owner-'))
    dirs.push(runDir)
    let releaseFirst
    let enteredFirst
    let active = 0
    let maxActive = 0
    let secondEntered = false
    const firstEntered = new Promise((resolve) => { enteredFirst = resolve })
    const holdFirst = new Promise((resolve) => { releaseFirst = resolve })
    const enter = async (hold) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      if (hold) {
        enteredFirst()
        await holdFirst
      } else secondEntered = true
      active -= 1
    }
    const options = { maxAgeMs: 1, retryMs: 2, timeoutMs: 500 }
    const first = withDispatchAdvanceLock(runDir, () => enter(true), options)
    await firstEntered
    await new Promise((resolve) => setTimeout(resolve, 10))
    const second = withDispatchAdvanceLock(runDir, () => enter(false), options)
    await new Promise((resolve) => setTimeout(resolve, 20))
    const overlapped = secondEntered
    releaseFirst()
    await Promise.all([first, second])

    expect(overlapped).toBe(false)
    expect(maxActive).toBe(1)
  })

  it('recovers a dispatch lock whose same-host owner pid is dead', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'dispatch-dead-owner-'))
    dirs.push(runDir)
    writeFileSync(join(runDir, '.dispatch-advance.lock'), JSON.stringify({
      pid: 999_999_999, hostname: hostname(), acquired_at: Date.now(), token: 'dead',
    }))
    let entered = false

    await withDispatchAdvanceLock(runDir, async () => { entered = true }, { retryMs: 2, timeoutMs: 500 })

    expect(entered).toBe(true)
  })

  it('rejects retained and cross-run capabilities', async () => {
    const runA = mkdtempSync(join(realpathSync(tmpdir()), 'claim-a-'))
    const runB = mkdtempSync(join(realpathSync(tmpdir()), 'claim-b-'))
    dirs.push(runA, runB)
    let retained
    await withDispatchAdvanceLock(runA, async (claim) => {
      retained = claim
      expect(() => underDispatchAdvanceLock(runB, claim, () => 'forbidden'))
        .toThrowError(expect.objectContaining({ code: 'DISPATCH_ADVANCE_CLAIM_INVALID' }))
    })

    expect(() => underDispatchAdvanceLock(runA, retained, () => 'replayed'))
      .toThrowError(expect.objectContaining({ code: 'DISPATCH_ADVANCE_CLAIM_INVALID' }))
  })

  it('serializes CLI transition/publication against direct dispatch-batch fencing', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'launch-lock-'))
    dirs.push(runDir)
    const { cli, entered, release } = heldCli(runDir)
    await entered
    const advanceDispatchFences = vi.fn(async () => required())
    const batch = dispatchBatch({ runDir, advanceDispatchFences })
    await Promise.resolve()
    await Promise.resolve()
    expect(advanceDispatchFences).not.toHaveBeenCalled()

    release()
    const [cliResult, batchResult] = await Promise.all([cli, batch])

    expect(cliResult.manifest_path).toBe('replacement.json')
    expect(batchResult).toMatchObject({ manifest_path: null, dispatched: [] })
    expect(advanceDispatchFences).toHaveBeenCalledOnce()
  })

  it('serializes CLI transition/publication against direct Stage 5 fencing', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'stage-lock-'))
    dirs.push(runDir)
    await installObjectsManifest(runDir, {
      strategy_objects: [{ name: 'Obj-B', status: 'pending' }], standalone_files: [],
    }, { expectedFormat: 'missing' })
    const task = defaultTask('R-lock', '/plan.md', null, {})
    task.stages.object_creation.status = 'in_progress'
    const state = { task, run: defaultRun('R-lock') }
    const { cli, entered, release } = heldCli(runDir)
    await entered
    const advanceDispatchFences = vi.fn(async () => required())
    const stage = runObjectCreation(state, { runDir, advanceDispatchFences })
    await Promise.resolve()
    await Promise.resolve()
    expect(advanceDispatchFences).not.toHaveBeenCalled()

    release()
    const [cliResult, stageResult] = await Promise.all([cli, stage])

    expect(cliResult.manifest_path).toBe('replacement.json')
    expect(stageResult.task.stages.object_creation.status).toBe('in_progress')
    expect(advanceDispatchFences).toHaveBeenCalledOnce()
  })

  it('serializes a published manifest mark against a concurrent pool transition', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'mark-lock-'))
    dirs.push(runDir)
    const unitId = 'scenario-mark'
    const outputPath = attemptResultPath(runDir, 'scenario', unitId, 1)
    const manifestPath = join(runDir, 'spawn_manifest.json')
    mkdirSync(join(runDir, 'scenarios', unitId, 'attempts', '1'), { recursive: true })
    writeFileSync(manifestPath, JSON.stringify({ requests: [{
      generation: 1,
      dispatch: { agentName: 'qa-scenario-executor', args: { output_file: outputPath },
        env: { QA_BROWSER_UNIT_ID: unitId } },
    }] }))
    const { cli, entered, release } = heldCli(runDir)
    await entered
    const advanceDispatchFences = vi.fn(async () => required())
    const mark = markUnitDispatched({
      runDir, kind: 'scenario', unitId, subagent: 'qa-scenario-executor',
      manifestPath, attempt: 1, advanceDispatchFences,
    }).then(() => null, (error) => error)
    await Promise.resolve()
    await Promise.resolve()
    expect(advanceDispatchFences).not.toHaveBeenCalled()

    release()
    const [cliResult, markError] = await Promise.all([cli, mark])

    expect(cliResult.manifest_path).toBe('replacement.json')
    expect(markError).toMatchObject({ code: 'TERMINATION_REQUIRED' })
    expect(await readEvents(runDir)).toEqual([])
  })
})
