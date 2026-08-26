import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { isUnmeasurable } from '../../../../../lib/run-trace/schema.mjs'
import { recordLlmCompletion, recordLlmDispatch } from '../../lib/trace/llmTrace.mjs'
import { closeOpenLlmCalls } from '../../lib/trace/llmSweep.mjs'
import { failStage, finishStage, haltStage, pauseStage } from '../../lib/pipeline/stageLifecycle.mjs'
import { foldedLlmOf, llmOf, makeTempRun, openStage } from './helpers.mjs'

const RUN_ID = '20260826T000000Z-llm-sweep'

let runDir
let opened

async function dispatchAnalyze(outputFile) {
  await recordLlmDispatch(runDir, {
    runId: RUN_ID,
    stage: 'analyze',
    attempt: opened.attempt,
    agentId: 'analyze-wdio-r1',
    agentName: 'qa-wdio-planner',
    outputFile,
    manifestPath: join(runDir, 'spawn_manifest_analyze.json'),
    promptWritten: true,
  })
}

beforeEach(async () => {
  runDir = makeTempRun('qa-wdio-llm-sweep-')
  opened = await openStage(runDir, { runId: RUN_ID, stage: 'analyze' })
})

afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('closeOpenLlmCalls', () => {
  it('fails a dispatched call whose output never landed when the stage ends', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    await dispatchAnalyze(outputFile)
    await closeOpenLlmCalls(runDir, { runId: RUN_ID, stage: 'analyze', attempt: 1, stageFailed: true })
    const [folded] = foldedLlmOf(runDir)
    expect(folded.lifecycle).toBe('failed')
    expect(folded.reason).toContain('automation_contract.draft.json')
    expect(isUnmeasurable(folded.tokens)).toBe(true)
  })

  it('is idempotent with an explicit completion', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    await dispatchAnalyze(outputFile)
    writeFileSync(outputFile, '{"ok":true}\n', 'utf8')
    await recordLlmCompletion(runDir, {
      runId: RUN_ID,
      stage: 'analyze',
      attempt: 1,
      agentId: 'analyze-wdio-r1',
      agentName: 'qa-wdio-planner',
      outputFile,
      manifestPath: join(runDir, 'spawn_manifest_analyze.json'),
      output: '{"ok":true}\n',
    })
    const before = llmOf(runDir).length
    await closeOpenLlmCalls(runDir, { runId: RUN_ID, stage: 'analyze', attempt: 1 })
    await closeOpenLlmCalls(runDir, { runId: RUN_ID, stage: 'analyze', attempt: 1 })
    expect(llmOf(runDir)).toHaveLength(before)
    expect(foldedLlmOf(runDir)).toHaveLength(1)
  })

  it('never throws with no trace, no run dir, or a dead channel', async () => {
    const empty = makeTempRun('qa-wdio-llm-sweep-empty-')
    try {
      await expect(closeOpenLlmCalls(empty, { stage: 'analyze', attempt: 1 })).resolves.toBeUndefined()
      await expect(closeOpenLlmCalls('/nope', { stage: 'analyze', attempt: 1 })).resolves.toBeUndefined()
      await expect(closeOpenLlmCalls(null, { stage: 'analyze', attempt: 1 })).resolves.toBeUndefined()
    } finally {
      rmSync(empty, { recursive: true, force: true })
    }
  })
})

describe('finish and fail sweep; halt and pause do not', () => {
  it('sweeps on finishStage when completion was never recorded', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    await dispatchAnalyze(outputFile)
    writeFileSync(outputFile, '{"ok":true}\n', 'utf8')
    await finishStage({
      runDir, runId: RUN_ID, stage: 'analyze', task: opened.task, attempt: opened.attempt,
    })
    const [folded] = foldedLlmOf(runDir)
    expect(folded.lifecycle).toBe('completed')
    expect(folded.halves).toEqual(['dispatched', 'completed'])
  })

  it('sweeps on failStage as failed when output never landed', async () => {
    const outputFile = join(runDir, 'ledger', 'never.json')
    await dispatchAnalyze(outputFile)
    await failStage({
      runDir, runId: RUN_ID, stage: 'analyze', task: opened.task, attempt: opened.attempt,
      error: 'stage failed',
    })
    expect(foldedLlmOf(runDir)[0].lifecycle).toBe('failed')
  })

  it('does not sweep-fail an in-flight call on halt or pause', async () => {
    const outputFile = join(runDir, 'ledger', 'in-flight.json')
    await dispatchAnalyze(outputFile)
    await pauseStage({
      runDir, runId: RUN_ID, stage: 'analyze', task: opened.task, attempt: opened.attempt,
      manifestPath: join(runDir, 'spawn_manifest_analyze.json'),
    })
    await haltStage({
      runDir, runId: RUN_ID, stage: 'analyze', task: opened.task, attempt: opened.attempt,
      reason: 'analysis-unconfirmed',
    })
    expect(foldedLlmOf(runDir)[0].lifecycle).toBe('dispatched')
    expect(llmOf(runDir).some((row) => row.lifecycle === 'failed')).toBe(false)
  })
})
