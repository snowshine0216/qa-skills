import { describe, it, expect, afterEach } from 'vitest'
import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { driveAnalyze } from '../../lib/analyze/driveAnalyze.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { writeDraft } from '../analyze/writeDraft.mjs'
import { CHECKOUT, analyzeTask, foldedLlmOf, llmOf, makeTempRun } from './helpers.mjs'

const RUN_ID = '20260826T000000Z-analyze-trace'
const FEATURE = 'FEAT-SYN'

function makeAnalyzeRun() {
  const runDir = makeTempRun('qa-wdio-analyze-trace-')
  mkdirSync(join(runDir, 'ledger'), { recursive: true })
  let task = analyzeTask(RUN_ID, FEATURE)
  const save = async (next) => { task = next }
  return {
    runDir,
    get task() { return task },
    drive: (current = task) => driveAnalyze({
      runDir,
      runId: RUN_ID,
      parsed: { feature: FEATURE, requestText: 'add a folder-filter suite' },
      task: current,
      save,
      checkoutRoot: CHECKOUT,
    }),
  }
}

describe('driveAnalyze llm dispatch identity', () => {
  let runDir

  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('does not double-count a resume that still has no draft', async () => {
    const run = makeAnalyzeRun()
    runDir = run.runDir
    const first = await run.drive()
    expect(first.spawn).toBeTruthy()
    expect(first.task.analyze_attempt).toBe(1)
    expect(llmOf(run.runDir).filter((row) => row.lifecycle === 'dispatched')).toHaveLength(1)

    const second = await run.drive(first.task)
    expect(second.spawn).toBeTruthy()
    expect(second.task.analyze_attempt).toBe(1)
    expect(llmOf(run.runDir).filter((row) => row.lifecycle === 'dispatched')).toHaveLength(1)
    expect(foldedLlmOf(run.runDir)).toHaveLength(1)
    expect(foldedLlmOf(run.runDir)[0].lifecycle).toBe('dispatched')
    expect(foldedLlmOf(run.runDir)[0].call_id).toContain('analyze-wdio-r1')
  })

  it('folds two planner rounds to two calls after an invalid draft', async () => {
    const run = makeAnalyzeRun()
    runDir = run.runDir
    const first = await run.drive()
    expect(first.task.analyze_attempt).toBe(1)
    await writeDraft(run.runDir, loadContractFixture('invalid-path'))
    const retry = await run.drive(first.task)
    expect(retry.spawn).toBeTruthy()
    expect(retry.task.analyze_attempt).toBe(2)

    const folded = foldedLlmOf(run.runDir)
    expect(folded).toHaveLength(2)
    expect(folded.map((call) => call.agent_id)).toEqual(['analyze-wdio-r1', 'analyze-wdio-r2'])
    expect(folded[0].call_id).toContain('analyze-wdio-r1')
    expect(folded[1].call_id).toContain('analyze-wdio-r2')
    expect(folded[0].lifecycle).toBe('completed')
    expect(folded[1].lifecycle).toBe('dispatched')
    expect(folded[0].halves).toEqual(['dispatched', 'completed'])
  })
})
