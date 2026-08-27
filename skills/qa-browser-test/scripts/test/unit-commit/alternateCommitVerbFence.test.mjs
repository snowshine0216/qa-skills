import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { handleCommitUnit } from '../../lib/unit-commit/runStageSubCommands.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { recordStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { attemptResultPath } from '../../lib/unit-commit/unitContainer.mjs'
import { ensureTerminationRequest } from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'
import { installRuntimeBinding, withDispatchIdentity } from '../dispatch-control/terminationLifecycleFixtures.mjs'

const dirs = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('write-meta termination fence', () => {
  it('rejects late output for the exact requested attempt before commit', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'write-meta-fence-'))
    dirs.push(runDir)
    const outputPath = attemptResultPath(runDir, 'scenario', 'scenario-01', 1)
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ scenario_id: 'scenario-01', status: 'pass' }))
    await appendEvent(runDir, {
      kind: 'scenario_start', stage: 'execution', id: 'scenario-01', scenario_id: 'scenario-01',
      attempt: 1, output_path: outputPath, timestamp: '2026-08-25T09:00:00.000Z',
    })
    const record = withDispatchIdentity({
      stage: 'execution', unit_kind: 'scenario', unit_id: 'scenario-01', generation: 1,
      output_path: outputPath, session_owner_dir: join(runDir, 'owner'),
    })
    await recordStageDispatches(runDir, [record])
    const binding = await installRuntimeBinding(runDir, record)
    await ensureTerminationRequest({
      runDir, identity: record.dispatch_identity, binding,
      requestedAt: '2026-08-25T09:45:00.000Z',
    })
    const commit = vi.fn()

    await expect(handleCommitUnit({
      stage: 'write-meta', runDir, scenarioId: 'scenario-01', generation: 1, commit,
    })).rejects.toMatchObject({ code: 'TERMINATION_REQUIRED' })
    expect(commit).not.toHaveBeenCalled()
  })

  it('rejects late object output for the exact requested attempt before commit', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'write-object-meta-fence-'))
    dirs.push(runDir)
    const outputPath = attemptResultPath(runDir, 'object', 'Obj-A', 1)
    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, JSON.stringify({ object_name: 'Obj-A', status: 'created' }))
    await appendEvent(runDir, {
      kind: 'object_start', stage: 'object_creation', id: 'Obj-A', object_name: 'Obj-A',
      attempt: 1, output_path: outputPath, timestamp: '2026-08-25T09:00:00.000Z',
    })
    const record = withDispatchIdentity({
      stage: 'object_creation', unit_kind: 'object', unit_id: 'Obj-A', generation: 1,
      output_path: outputPath, session_owner_dir: join(runDir, 'owner'),
    })
    await recordStageDispatches(runDir, [record])
    const binding = await installRuntimeBinding(runDir, record)
    await ensureTerminationRequest({
      runDir, identity: record.dispatch_identity, binding,
      requestedAt: '2026-08-25T09:45:00.000Z',
    })
    const commit = vi.fn()

    await expect(handleCommitUnit({
      stage: 'write-object-meta', runDir, objectName: 'Obj-A', attempt: 1, commit,
    })).rejects.toMatchObject({ code: 'TERMINATION_REQUIRED' })
    expect(commit).not.toHaveBeenCalled()
  })
})
