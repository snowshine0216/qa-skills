import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runV3Execution } from '../../lib/coverage-contract/v3ExecutionDispatch.mjs'
import { runExecution } from '../../lib/pipeline/executionStage.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function setup() {
  const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'direct-fence-'))
  dirs.push(runDir)
  const task = defaultTask('R-direct', '/plan.md', null, {})
  task.stages.execution.status = 'in_progress'
  return { runDir, state: { task, run: defaultRun('R-direct') } }
}

const required = () => ({
  termination_required: [{
    status: 'termination_required',
    identity: { kind: 'object', unit_id: 'Obj-A', generation: 1 },
  }],
})

describe('direct Stage 6 aggregate termination fence', () => {
  it('v3 returns before runtime selection when any pool needs termination', async () => {
    const { runDir, state } = setup()
    const advanceDispatchFences = vi.fn(async () => required())

    const result = await runV3Execution(state, { runDir, advanceDispatchFences }, {})

    expect(result).toBe(state)
    expect(advanceDispatchFences).toHaveBeenCalledOnce()
  })

  it('classic returns before state preparation or selection when any pool needs termination', async () => {
    const { runDir, state } = setup()
    const advanceDispatchFences = vi.fn(async () => required())

    const result = await runExecution(state, { runDir, advanceDispatchFences })

    expect(result).toBe(state)
    expect(advanceDispatchFences).toHaveBeenCalledOnce()
  })
})
