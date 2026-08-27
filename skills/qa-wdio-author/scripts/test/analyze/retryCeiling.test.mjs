import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defaultTask } from '../../lib/pipeline/runState.mjs'
import { plannerManifestPath } from '../../lib/analyze/buildPlannerManifest.mjs'
import { driveAnalyze } from '../../lib/analyze/driveAnalyze.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { writeDraft } from './writeDraft.mjs'

const CHECKOUT = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'sql-view-checkout',
)

describe('analyze attempt ceiling', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('does not spawn a third planner dispatch after two invalid drafts', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-analyze-ceiling-'))
    mkdirSync(join(runDir, 'ledger'), { recursive: true })
    let task = {
      ...defaultTask('FEAT-SYN', {}, { runId: 'ceiling-1' }),
      qa_plan: '/tmp/qa_plan_final.md',
    }
    const save = async (next) => { task = next }
    const drive = () => driveAnalyze({
      runDir,
      runId: 'ceiling-1',
      parsed: { feature: 'FEAT-SYN', requestText: 'add a folder-filter suite' },
      task,
      save,
      checkoutRoot: CHECKOUT,
    })

    const first = await drive()
    expect(first.spawn).toBeTruthy()
    await writeDraft(runDir, loadContractFixture('invalid-path'))
    const second = await drive()
    expect(second.spawn).toBeTruthy()
    expect(second.task.analyze_attempt).toBe(2)
    const third = await drive()
    expect(third.spawn).toBeUndefined()
    expect(third.halt).toContain('analysis-unconfirmed')
    const fourth = await drive()
    expect(fourth.spawn).toBeUndefined()
    expect(fourth.halt).toContain('analysis-unconfirmed')
    expect(fourth.task.analyze_attempt).toBe(2)
    expect(existsSync(plannerManifestPath(runDir))).toBe(true)
  })
})
