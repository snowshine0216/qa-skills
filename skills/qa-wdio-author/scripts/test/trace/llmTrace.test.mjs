import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { dispatchReceiptPath } from '../../../../../lib/run-trace/agentRegistry.mjs'
import { promptSidecarPath, usageSidecarPath } from '../../../../../lib/run-trace/llm.mjs'
import { isUnmeasurable, validateRecord } from '../../../../../lib/run-trace/schema.mjs'
import {
  recordLlmCompletion,
  recordLlmDispatch,
} from '../../lib/trace/llmTrace.mjs'
import { foldedLlmOf, llmOf, makeTempRun, openStage, traceOf } from './helpers.mjs'

const RUN_ID = '20260826T000000Z-llm-trace'
const FEATURE = 'FEAT-SYN'

let runDir

function callFor(outputFile, extras = {}) {
  return {
    runId: RUN_ID,
    stage: 'analyze',
    attempt: 1,
    agentId: 'analyze-wdio-r1',
    agentName: 'qa-wdio-planner',
    outputFile,
    manifestPath: join(runDir, 'spawn_manifest_analyze.json'),
    ...extras,
  }
}

beforeEach(async () => {
  runDir = makeTempRun('qa-wdio-llm-trace-')
  const opened = await openStage(runDir, { runId: RUN_ID, stage: 'analyze', feature: FEATURE })
  expect(opened.attempt).toBe(1)
})

afterEach(() => rmSync(runDir, { recursive: true, force: true }))

describe('recordLlmDispatch', () => {
  it('writes one valid llm record with planned output and unmeasurable tokens', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    await recordLlmDispatch(runDir, { ...callFor(outputFile), promptWritten: true })
    const [record] = llmOf(runDir)
    expect(validateRecord(record)).toEqual([])
    expect(record).toMatchObject({
      kind: 'llm',
      lifecycle: 'dispatched',
      stage: 'analyze',
      attempt: 1,
      run_id: RUN_ID,
      agent_id: 'analyze-wdio-r1',
      output_path: outputFile,
      prompt_path: promptSidecarPath(outputFile),
      token_source: null,
    })
    expect(isUnmeasurable(record.tokens)).toBe(true)
  })

  it('omits prompt_path when the sidecar write failed', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    await recordLlmDispatch(runDir, { ...callFor(outputFile), promptWritten: false })
    expect(llmOf(runDir)[0].prompt_path).toBeNull()
  })

  it('never throws when the trace channel is dead', async () => {
    const call = callFor('/run/missing.json', { promptWritten: true })
    await expect(recordLlmDispatch('/definitely/not/a/dir', call)).resolves.toBeUndefined()
    await expect(recordLlmDispatch(null, call)).resolves.toBeUndefined()
  })

  it('does not append a second dispatched half for the same call_id', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    const call = { ...callFor(outputFile), promptWritten: true }
    await recordLlmDispatch(runDir, call)
    await recordLlmDispatch(runDir, call)
    expect(llmOf(runDir)).toHaveLength(1)
  })
})

describe('dispatch then completion fold to one call', () => {
  it('joins halves and takes tokens from classifyTokens', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    const call = callFor(outputFile)
    await recordLlmDispatch(runDir, { ...call, promptWritten: true })
    mkdirSync(dirname(outputFile), { recursive: true })
    writeFileSync(promptSidecarPath(outputFile), 'p'.repeat(8000), 'utf8')
    await recordLlmCompletion(runDir, { ...call, output: 'x'.repeat(4000) })
    const rows = llmOf(runDir)
    expect(rows.map((row) => row.lifecycle)).toEqual(['dispatched', 'completed'])
    expect(new Set(rows.map((row) => row.call_id)).size).toBe(1)
    const [folded] = foldedLlmOf(runDir)
    expect(folded.halves).toEqual(['dispatched', 'completed'])
    expect(folded.lifecycle).toBe('completed')
    expect(folded.token_source).toBe('estimated')
    expect(folded.tokens.value.output).toBe(1000)
    expect(folded.tokens.value.input).toBe(2000)
  })
})

describe('token provenance stays distinct', () => {
  it('uses an exact usage sidecar when it is structured and non-zero', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    mkdirSync(dirname(outputFile), { recursive: true })
    writeFileSync(outputFile, '{"ok":true}', 'utf8')
    writeFileSync(usageSidecarPath(outputFile), JSON.stringify({
      schema_version: 1,
      source: 'exact',
      input_tokens: 321,
      output_tokens: 654,
      cache_read_tokens: 12,
      cache_creation_tokens: 3,
    }), 'utf8')
    await recordLlmCompletion(runDir, {
      ...callFor(outputFile),
      output: '{"ok":true}',
    })
    const [record] = llmOf(runDir)
    expect(record.token_source).toBe('exact')
    expect(record.tokens.value).toMatchObject({ input: 321, output: 654 })
  })

  it('estimates from prompt and output text when no usable sidecar exists', async () => {
    const outputFile = join(runDir, 'ledger', 'draft.json')
    await recordLlmCompletion(runDir, { ...callFor(outputFile), output: 'x'.repeat(4000) })
    expect(llmOf(runDir)[0].token_source).toBe('estimated')
    expect(llmOf(runDir)[0].tokens.measurable).toBe(true)
  })

  it('leaves tokens unmeasurable when output text is missing', async () => {
    const outputFile = join(runDir, 'ledger', 'missing.json')
    await recordLlmCompletion(runDir, { ...callFor(outputFile), output: null })
    const [record] = llmOf(runDir)
    expect(isUnmeasurable(record.tokens)).toBe(true)
    expect(record.token_source).toBeNull()
    expect(record.tokens.value).toBeNull()
  })
})

describe('receipt-required completion', () => {
  it('accepts a validated receipt with an empty profile_digest', async () => {
    const outputFile = join(runDir, 'ledger', 'automation_contract.draft.json')
    const manifestPath = join(runDir, 'spawn_manifest_analyze.json')
    mkdirSync(dirname(outputFile), { recursive: true })
    writeFileSync(manifestPath, JSON.stringify({
      requests: [{ dispatch: { agentName: 'qa-wdio-planner', args: {
        label: 'analyze-wdio-r1',
        output_file: outputFile,
        dispatch_receipt_path: dispatchReceiptPath(outputFile),
      } } }],
    }), 'utf8')
    writeFileSync(dispatchReceiptPath(outputFile), JSON.stringify({
      schema_version: 1,
      runtime: 'codex',
      agent_id: 'analyze-wdio-r1',
      agent_type: 'qa-wdio-planner',
      model: 'gpt-5.6-sol',
      model_source: 'parent_attested_runtime',
      profile_digest: '',
      dispatched_at: '2026-08-26T00:00:00.000Z',
      output_path: outputFile,
    }), 'utf8')

    await recordLlmCompletion(runDir, {
      ...callFor(outputFile, { manifestPath }),
      output: '{"ok":true}',
    })

    expect(llmOf(runDir)[0]).toMatchObject({
      model: { measurable: true, value: 'gpt-5.6-sol' },
      model_source: 'dispatch_receipt',
      runtime: 'codex',
      receipt_required: true,
      receipt_status: 'validated',
    })
    expect(traceOf(runDir).filter((row) => row.kind === 'step' && row.name === 'dispatch_receipt_validation'))
      .toEqual([])
  })

  it('does not treat an empty-string dispatch_receipt_path as a legacy exemption', async () => {
    const outputFile = join(runDir, 'ledger', 'malformed.json')
    const manifestPath = join(runDir, 'malformed-manifest.json')
    writeFileSync(manifestPath, JSON.stringify({
      requests: [{ dispatch: { args: {
        output_file: outputFile,
        dispatch_receipt_path: '',
      } } }],
    }), 'utf8')

    await recordLlmCompletion(runDir, {
      ...callFor(outputFile, { manifestPath, agentName: 'qa-wdio-planner' }),
      output: 'body',
    })

    expect(llmOf(runDir)[0].receipt_required).toBeNull()
    expect(traceOf(runDir).find((row) => row.kind === 'step' && row.name === 'dispatch_receipt_validation')?.status)
      .toBe('failed')
  })
})

describe('cost_events.jsonl stays independent of llm rows', () => {
  it('does not write llm data into the lifecycle oracle', async () => {
    const before = readFileSync(join(runDir, 'cost_events.jsonl'))
    const outputFile = join(runDir, 'ledger', 'draft.json')
    await recordLlmDispatch(runDir, { ...callFor(outputFile), promptWritten: true })
    await recordLlmCompletion(runDir, { ...callFor(outputFile), output: 'body' })
    expect(readFileSync(join(runDir, 'cost_events.jsonl')).equals(before)).toBe(true)
  })
})
