import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkCompleteness } from '../../../../../lib/run-trace/completeness.mjs'
import { buildLlmDispatch } from '../../../../../lib/run-trace/llm.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import {
  COST_EVENTS_FILENAME,
  generateRunReport,
  RUN_REPORT_FILENAME,
} from '../../../../../lib/run-trace/reportIo.mjs'
import { authorCoverageReceiptPath } from '../../lib/author/artifactPaths.mjs'
import {
  automationRequirementsPath,
  contractDraftPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackMarkdownPath,
  planFeedbackMetaPath,
  sourceInventoryPath,
} from '../../lib/contract/paths.mjs'
import { defaultRun, defaultTask, saveState } from '../../lib/pipeline/runState.mjs'
import { GENERIC_V2_PIPELINE } from '../../lib/pipeline/stagePipeline.mjs'
import { beginStage, finishStage } from '../../lib/pipeline/stageLifecycle.mjs'
import { declaredStageIo } from '../../lib/trace/declaredIo.mjs'
import { stageInvocationParams } from '../../lib/trace/invocationParams.mjs'
import { recordGate, recordStageOutputIo, V2_GATES } from '../../lib/trace/stageEvidence.mjs'

const readJsonl = (path) => {
  try {
    return readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
  } catch {
    return []
  }
}

const FEATURE = 'FEAT-SYN'
const RUN_ID = '20260826T000000Z-evidence'

function makeTask(overrides = {}) {
  return {
    ...defaultTask(FEATURE, {
      env: 'pq2sm',
      envUrl: 'https://library.example.com/MicroStrategyLibrary/',
      users: [{ role: 'author', username: 'alice' }],
      passwordEnv: { author: 'WDIO_PRIMARY' },
      requestFile: '/tmp/request.txt',
    }, { runId: RUN_ID }),
    qa_plan: '/tmp/qa_plan_final.md',
    automation_user: 'alice',
    password: 'hunter2',
    ...overrides,
  }
}

describe('stageInvocationParams', () => {
  it('allowlists safe fields and omits password values', () => {
    const { entry, params } = stageInvocationParams({
      stage: 'analyze',
      task: makeTask({ plan_digest: 'abc', analyze_attempt: 1 }),
    })
    expect(entry).toBe('qa-wdio-author analyze')
    expect(params).toMatchObject({
      feature: FEATURE,
      run_id: RUN_ID,
      env: 'pq2sm',
      env_url: 'https://library.example.com/MicroStrategyLibrary/',
      qa_plan: '/tmp/qa_plan_final.md',
      request_file: '/tmp/request.txt',
      automation_user: 'alice',
      users: [{ role: 'author', username: 'alice' }],
      role_env: { author: 'WDIO_PRIMARY' },
      plan_digest: 'abc',
      analyze_attempt: 1,
    })
    expect(params).not.toHaveProperty('password')
    expect(JSON.stringify(params)).not.toMatch(/hunter2/)
  })
})

describe('declaredStageIo', () => {
  it('declares analyze draft and inventory outputs', () => {
    const rows = declaredStageIo({
      stage: 'analyze',
      runDir: '/tmp/run',
      task: { qa_plan: '/tmp/qa_plan_final.md' },
    })
    expect(rows.some((row) => row.direction === 'out' && row.path === contractDraftPath('/tmp/run') && row.declared)).toBe(true)
    expect(rows.some((row) => row.direction === 'out' && row.path === sourceInventoryPath('/tmp/run') && row.declared)).toBe(true)
    expect(rows.some((row) => row.direction === 'in' && row.path === '/tmp/qa_plan_final.md')).toBe(true)
  })

  it('omits bind_map when bindings are not required', () => {
    const rows = declaredStageIo({
      stage: 'bind',
      runDir: '/tmp/run',
      bindRequired: false,
    })
    expect(rows.some((row) => String(row.path).endsWith('bind_map.json'))).toBe(false)
  })

  it('declares the persisted v2 sidecar, plan-feedback history, and coverage receipt', () => {
    const runDir = '/tmp/run'
    const analyze = declaredStageIo({
      stage: 'analyze',
      runDir,
      task: { qa_plan: '/tmp/qa_plan_final.md' },
    })
    const plan = declaredStageIo({
      stage: 'plan',
      runDir,
      task: { plan_feedback_round: 1 },
    })
    const author = declaredStageIo({ stage: 'author', runDir })
    expect(analyze.some((row) => row.direction === 'in' && row.path === automationRequirementsPath(runDir))).toBe(true)
    expect(plan.map((row) => row.path)).toEqual(expect.arrayContaining([
      planFeedbackMarkdownPath(runDir, 1),
      planFeedbackMetaPath(runDir, 1),
      historyContractPath(runDir, 1),
      historyPlanPath(runDir, 1),
    ]))
    expect(author.some((row) => row.direction === 'out' && row.path === authorCoverageReceiptPath(runDir))).toBe(true)
  })
})

describe('beginStage invocation and analyze I/O', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-evidence-'))
    mkdirSync(join(runDir, 'ledger'), { recursive: true })
    mkdirSync(join(runDir, 'context'), { recursive: true })
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('writes one allowlisted invocation at open with no password substring', async () => {
    await beginStage({
      runDir,
      runId: RUN_ID,
      stage: 'analyze',
      task: makeTask(),
    })
    const invocations = readJsonl(join(runDir, 'trace.jsonl')).filter((row) => row.kind === 'invocation')
    expect(invocations).toHaveLength(1)
    expect(invocations[0].entry).toBe('qa-wdio-author analyze')
    expect(invocations[0].params.feature).toBe(FEATURE)
    expect(invocations[0].params).not.toHaveProperty('password')
    expect(JSON.stringify(invocations[0])).not.toMatch(/hunter2/)
    expect(JSON.stringify(invocations[0])).not.toMatch(/password/i)
  })

  it('marks the contract draft present after a fixture is written', async () => {
    const begun = await beginStage({
      runDir,
      runId: RUN_ID,
      stage: 'analyze',
      task: makeTask(),
    })
    writeFileSync(contractDraftPath(runDir), '{"version":"wdio-author-contract/v1"}\n')
    await recordStageOutputIo({
      runDir,
      runId: RUN_ID,
      stage: 'analyze',
      attempt: begun.attempt,
      task: begun.task,
    })
    const outputs = readJsonl(join(runDir, 'trace.jsonl')).filter((row) => (
      row.kind === 'io' && row.direction === 'out'
    ))
    const draft = outputs.find((row) => row.path === contractDraftPath(runDir))
    expect(draft).toMatchObject({ declared: true, present: true })
    expect(draft.bytes).toBeGreaterThan(0)
    const inventory = outputs.find((row) => row.path === sourceInventoryPath(runDir))
    expect(inventory.declared).toBe(true)
    expect(inventory.present).toBe(false)
  })
})

describe('completeness on a finalized v2 run', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-complete-'))
    mkdirSync(join(runDir, 'ledger'), { recursive: true })
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  async function finalizeShell(task) {
    await saveState(runDir, {
      task,
      run: { ...defaultRun(FEATURE, { runId: RUN_ID }), finalized_at: '2026-08-26T12:00:00.000Z' },
    })
  }

  it('reports missing_declared_artifact when a declared analyze output is absent', async () => {
    const begun = await beginStage({
      runDir,
      runId: RUN_ID,
      stage: 'analyze',
      task: makeTask(),
    })
    const finished = await finishStage({
      runDir,
      runId: RUN_ID,
      stage: 'analyze',
      task: begun.task,
      attempt: begun.attempt,
    })
    await finalizeShell(finished.task)
    const { report } = generateRunReport({
      runDir,
      pipeline: GENERIC_V2_PIPELINE,
      generatedAt: '2026-08-26T12:00:01.000Z',
    })
    const types = report.completeness.violations.map((row) => row.type)
    expect(types).toContain('missing_declared_artifact')
  })

  it('reports llm_call_without_output for a dispatched-only analyze call', async () => {
    const begun = await beginStage({
      runDir,
      runId: RUN_ID,
      stage: 'analyze',
      task: makeTask(),
    })
    const cost = readJsonl(join(runDir, COST_EVENTS_FILENAME))
    const startTs = cost.find((event) => (
      event.kind === 'start' && event.stage === 'analyze' && event.attempt === begun.attempt
    )).timestamp
    const dispatchTs = new Date(Date.parse(startTs) + 500).toISOString()
    const closeTs = new Date(Date.parse(startTs) + 1000).toISOString()
    await appendTrace(runDir, buildLlmDispatch({
      runId: RUN_ID,
      stage: 'analyze',
      attempt: begun.attempt,
      timestamp: dispatchTs,
      callId: `analyze::${begun.attempt}::analyze-wdio-r1::draft.json`,
      agentId: 'analyze-wdio-r1',
      outputPath: join(runDir, 'ledger', 'automation_contract.draft.json'),
    }))
    const trace = readJsonl(join(runDir, 'trace.jsonl'))
    const result = checkCompleteness({
      pipeline: GENERIC_V2_PIPELINE,
      costEvents: [
        ...cost,
        { kind: 'end', stage: 'analyze', attempt: begun.attempt, timestamp: closeTs, lifecycle: 'close' },
      ],
      traceRecords: [
        ...trace,
        {
          schema_version: 'run-trace/v1',
          kind: 'stage',
          ts: closeTs,
          run_id: RUN_ID,
          stage: 'analyze',
          attempt: begun.attempt,
          lifecycle: 'close',
          reason: null,
          error: null,
        },
      ],
      status: 'finalized',
    })
    expect(result.violations.map((row) => row.type)).toContain('llm_call_without_output')
  })

  it('leaves cost_events.jsonl and trace.jsonl byte-identical', async () => {
    const begun = await beginStage({
      runDir,
      runId: RUN_ID,
      stage: 'init',
      task: makeTask(),
    })
    await finishStage({
      runDir,
      runId: RUN_ID,
      stage: 'init',
      task: begun.task,
      attempt: begun.attempt,
    })
    await finalizeShell(makeTask())
    const before = [
      readFileSync(join(runDir, COST_EVENTS_FILENAME), 'utf8'),
      readFileSync(join(runDir, 'trace.jsonl'), 'utf8'),
    ]
    generateRunReport({
      runDir,
      pipeline: GENERIC_V2_PIPELINE,
      generatedAt: '2026-08-26T12:00:01.000Z',
    })
    expect([
      readFileSync(join(runDir, COST_EVENTS_FILENAME), 'utf8'),
      readFileSync(join(runDir, 'trace.jsonl'), 'utf8'),
    ]).toEqual(before)
    expect(readFileSync(join(runDir, RUN_REPORT_FILENAME), 'utf8')).toBeTruthy()
  })
})

describe('V2 gates', () => {
  let runDir

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qa-wdio-gates-'))
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
  })

  it('can record each of the eight named gate ids', async () => {
    for (const gate of V2_GATES) {
      await recordGate({
        runDir,
        runId: RUN_ID,
        stage: 'finalize',
        attempt: 1,
        gate,
        verdict: 'pass',
      })
    }
    const gates = readJsonl(join(runDir, 'trace.jsonl'))
      .filter((row) => row.kind === 'gate')
      .map((row) => row.gate)
    expect(gates).toEqual([...V2_GATES])
  })
})
