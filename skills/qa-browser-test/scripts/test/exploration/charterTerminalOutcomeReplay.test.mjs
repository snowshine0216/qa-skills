import { readFile, writeFile } from 'node:fs/promises'
import { describe, expect, it, vi } from 'vitest'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { advanceClassicDispatchLifecycle } from '../../lib/dispatch-control/v3DispatchLifecycle.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { appendCommitPending } from '../../lib/dispatch-control/dispatchTransitionRecovery.mjs'
import { commitAuxiliaryResult } from '../../lib/execution-control/auxiliaryCommit.mjs'
import { readActionBudget } from '../../lib/exploration/actionBudget.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { prepareTerminalCommitFixture } from './fixtures/charterTerminalLifecycleFixture.mjs'

describe('exploration terminal outcome replay', () => {
  it.each(['passed', 'failed', 'inconclusive'])(
    'resumes exact %s terminal commit after receipt before releasing pending stage', async (outcome) => {
      const prepared = await prepareTerminalCommitFixture({ runtimeBinding: true })
      const { files } = prepared
      const [record] = await readStageDispatches(files.runDir, 'execution')
      const result = { ...prepared.result, outcome }
      await writeFile(record.output_path, canonicalLeanJson(result))
      await appendCommitPending(files.runDir, record, new Date().toISOString())
      const crash = Object.assign(new Error('after receipt'), { code: 'TEST_AFTER_RECEIPT' })
      await expect(commitAuxiliaryResult({ runDir: files.runDir, auxId: result.aux_id,
        generation: 1, resultFile: record.output_path,
        _afterTerminalReceipt: () => { throw crash } })).rejects.toBe(crash)
      await expect(readActionBudget(files.runDir, result.aux_id, 1))
        .resolves.toMatchObject({ status: 'reserved' })
      const commitAuxiliary = vi.fn((input) => commitAuxiliaryResult(input))
      const replay = await advanceClassicDispatchLifecycle({ runDir: files.runDir,
        observedAt: new Date().toISOString(), close: async () => ({ ok: true, gone: true }),
        commitAuxiliary })
      expect(replay).toMatchObject({ commits: [result.aux_id], retries: [], exhausted: [],
        active: [], termination_required: [] })
      expect(commitAuxiliary).toHaveBeenCalledOnce()
      await expect(readActionBudget(files.runDir, result.aux_id, 1))
        .resolves.toMatchObject({ status: 'settled' })
      const journal = (await readFile(`${files.runDir}/exploration/risk_journal.jsonl`, 'utf8'))
        .trim().split('\n').map(JSON.parse)
      expect(journal).toHaveLength(1)
      expect(journal[0]).toMatchObject({ charter_id: result.aux_id,
        disposition: outcome === 'passed' ? 'passed' : 'inconclusive', planned_credit: false })
      expect((await readEvents(files.runDir)).some((event) => event.object_name === result.aux_id
        && event.attempt === 2)).toBe(false)
    })
})
