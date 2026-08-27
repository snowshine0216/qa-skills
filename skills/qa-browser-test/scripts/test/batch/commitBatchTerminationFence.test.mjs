import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildPreparedBatch } from '../../lib/batch/preparedBatch.mjs'
import { commitBatch } from '../../lib/batch/commitBatch.mjs'
import { appendEvent } from '../../lib/unit-commit/eventsLogger.mjs'
import { attemptResultPath, attemptScratchDir } from '../../lib/unit-commit/unitContainer.mjs'
import { ensureTerminationRequest } from '../../lib/dispatch-control/runtimeTerminationLedger.mjs'
import { installRuntimeBinding } from '../dispatch-control/terminationLifecycleFixtures.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function sourceRequest(runDir, unitId) {
  const output = attemptResultPath(runDir, 'scenario', unitId, 1)
  const scratch = attemptScratchDir(runDir, 'scenario', unitId, 1)
  mkdirSync(scratch, { recursive: true })
  writeFileSync(output, JSON.stringify({
    scenario_id: unitId, status: 'pass', steps_total: 1, steps_pass: 1,
  }))
  return { unit_id: unitId, generation: 1, prompt: `Run ${unitId}`, output_path: output, scratch_dir: scratch }
}

describe('commitBatch termination fence', () => {
  it('rejects a requested attempt while committing an unaffected sibling', async () => {
    const runDir = mkdtempSync(join(realpathSync(tmpdir()), 'commit-batch-fence-'))
    dirs.push(runDir)
    mkdirSync(join(runDir, 'batches'), { recursive: true })
    const owner = join(runDir, 'owner')
    const record = buildPreparedBatch({
      runDir, laneMode: 'parallel', sessionOwnerDir: owner,
      requests: [sourceRequest(runDir, 'late'), sourceRequest(runDir, 'sibling')],
    })
    writeFileSync(join(runDir, 'batches', 'prepared_batch.json'), JSON.stringify(record))
    for (const request of record.requests) {
      await appendEvent(runDir, {
        kind: 'scenario_start', stage: 'execution', id: request.unit_id,
        scenario_id: request.unit_id, attempt: 1, timestamp: '2026-08-25T09:00:00.000Z',
      })
    }
    const late = { ...record.requests[0], unit_kind: 'scenario' }
    const binding = await installRuntimeBinding(runDir, late)
    await ensureTerminationRequest({
      runDir, identity: late.dispatch_identity, binding,
      requestedAt: '2026-08-25T09:45:00.000Z',
    })
    const commit = vi.fn()

    const result = await commitBatch({ runDir, commit, sessionOwnerDir: owner })

    expect(result.outcomes).toEqual([
      { unit_id: 'late', outcome: 'termination_required' },
      { unit_id: 'sibling', outcome: 'committed' },
    ])
    expect(commit).toHaveBeenCalledTimes(1)
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ unitId: 'sibling' }))
  })
})
