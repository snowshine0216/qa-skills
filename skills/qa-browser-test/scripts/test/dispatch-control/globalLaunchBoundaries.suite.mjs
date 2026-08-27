import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runObjectCreation } from '../../lib/object-provisioning/objectCreationStage.mjs'
import { dispatchBatch } from '../../lib/batch/dispatchBatch.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const required = () => ({
  termination_required: [{ status: 'termination_required',
    identity: { kind: 'scenario', unit_id: 'other-pool', generation: 1 } }],
})
function setup() {
  const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'launch-fence-'))
  dirs.push(runDir)
  const task = defaultTask('R-launch', '/plan.md', null, {})
  task.stages.object_creation.status = 'in_progress'
  return { runDir, state: { task, run: defaultRun('R-launch') } }
}

describe('global termination fence at attempt-spending launch boundaries', () => {
  it('direct Stage 5 returns before object selection or publication', async () => {
    const { runDir, state } = setup()
    await installObjectsManifest(runDir, {
      strategy_objects: [{ name: 'Obj-A', status: 'pending' }], standalone_files: [],
    }, { expectedFormat: 'missing' })
    const advanceDispatchFences = vi.fn(async () => required())

    const result = await runObjectCreation(state, { runDir, advanceDispatchFences })

    expect(result.task.stages.object_creation.status).toBe('in_progress')
    expect(advanceDispatchFences).toHaveBeenCalledOnce()
  })

  it('dispatch-batch returns before prepared read, auth, cleanup, or booking', async () => {
    const { runDir } = setup()
    const advanceDispatchFences = vi.fn(async () => required())
    const ensureAuth = vi.fn()
    const markDispatched = vi.fn()
    const clearStagedScreenshots = vi.fn()

    const result = await dispatchBatch({
      runDir, advanceDispatchFences, ensureAuth, markDispatched, clearStagedScreenshots,
    })

    expect(result).toMatchObject({ manifest_path: null, dispatched: [] })
    expect(result.termination_required).toHaveLength(1)
    expect(ensureAuth).not.toHaveBeenCalled()
    expect(markDispatched).not.toHaveBeenCalled()
    expect(clearStagedScreenshots).not.toHaveBeenCalled()
  })
})
