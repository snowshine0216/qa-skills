import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCase } from '../runCase.mjs'
import { defineAdapter } from '../adapter.mjs'

const passGuardrail = (id) => ({ id, check: async () => ({ ok: true }) })
const failGuardrail = (id, msg = 'failed') => ({ id, check: async () => ({ ok: false, failure: msg }) })

function makeAdapter(overrides = {}) {
  return defineAdapter({
    name: 'test-adapter',
    version: '0.0.1',
    stages: [{ id: 'stage_a', retryable: true, maxRounds: 3 }],
    loadCase: async () => ({ caseCtx: true }),
    runStage: async () => ({ ok: true }),
    ...overrides,
  })
}

describe('runCase', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'runcase-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('clean pass — single stage succeeds on round 1', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'C1', fixture: 'f1' }, { runDir })
    expect(result.caseId).toBe('C1')
    expect(result.verdict).toBe('pass')
    expect(result.stages).toHaveLength(1)
    expect(result.stages[0]).toMatchObject({ stageId: 'stage_a', round: 1, ok: true })
  })

  it('rescue — retryable stage fails round 1 then passes round 2', async () => {
    let calls = 0
    const adapter = makeAdapter({
      runStage: async () => { calls++; return { ok: calls >= 2 } },
    })
    const result = await runCase(adapter, { id: 'C2', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('pass')
    expect(result.stages[0]).toMatchObject({ stageId: 'stage_a', round: 2, ok: true })
    expect(result.stages[0].exhausted).toBeFalsy()
  })

  it('exhausted — retryable stage never passes within maxRounds', async () => {
    const adapter = makeAdapter({
      stages: [{ id: 'stage_a', retryable: true, maxRounds: 2 }],
      runStage: async () => ({ ok: false }),
    })
    const result = await runCase(adapter, { id: 'C3', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('fail')
    expect(result.stages[0]).toMatchObject({ ok: false, exhausted: true })
  })

  it('non-retryable failure — verdict fail', async () => {
    const adapter = makeAdapter({
      stages: [{ id: 'stage_a', retryable: false }],
      runStage: async () => ({ ok: false }),
    })
    const result = await runCase(adapter, { id: 'C4', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('fail')
    expect(result.stages[0]).toMatchObject({ ok: false, retryable: false })
    expect(result.stages[0].exhausted).toBeFalsy()
  })

  it('gate-blocked — guardrail in gate policy fails, verdict is fail', async () => {
    const adapter = makeAdapter({
      guardrails: { stage_a: [failGuardrail('ledger_exists', 'file missing')] },
      gates: { stage_a: ['ledger_exists'] },
    })
    const result = await runCase(adapter, { id: 'C5', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('fail')
    expect(result.gates.passed).toBe(false)
    expect(result.gates.blocking[0]).toMatchObject({ stageId: 'stage_a', gateId: 'ledger_exists' })
  })

  it('passing guardrail in gate policy does not block', async () => {
    const adapter = makeAdapter({
      guardrails: { stage_a: [passGuardrail('ledger_exists')] },
      gates: { stage_a: ['ledger_exists'] },
    })
    const result = await runCase(adapter, { id: 'C5b', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('pass')
    expect(result.gates.passed).toBe(true)
  })

  it('onStageStart and onStageEnd hooks called with correct args', async () => {
    const starts = []
    const ends = []
    const adapter = makeAdapter()
    await runCase(adapter, { id: 'C6', fixture: 'f1' }, {
      runDir,
      onStageStart: (ev) => starts.push(ev),
      onStageEnd: (ev) => ends.push(ev),
    })
    expect(starts).toHaveLength(1)
    expect(starts[0]).toMatchObject({ stageId: 'stage_a', round: 1 })
    expect(ends).toHaveLength(1)
    expect(ends[0]).toMatchObject({ stageId: 'stage_a', round: 1, ok: true })
  })

  it('hooks called each round during rescue', async () => {
    let calls = 0
    const starts = []
    const ends = []
    const adapter = makeAdapter({
      stages: [{ id: 'stage_a', retryable: true, maxRounds: 3 }],
      runStage: async () => { calls++; return { ok: calls >= 3 } },
    })
    await runCase(adapter, { id: 'C7', fixture: 'f1' }, {
      runDir,
      onStageStart: (ev) => starts.push(ev),
      onStageEnd: (ev) => ends.push(ev),
    })
    expect(starts).toHaveLength(3)
    expect(starts.map((s) => s.round)).toEqual([1, 2, 3])
    expect(ends.map((e) => e.ok)).toEqual([false, false, true])
  })

  it('multi-stage — all stages run in order', async () => {
    const adapter = makeAdapter({
      stages: [
        { id: 'stage_a', retryable: true, maxRounds: 1 },
        { id: 'stage_b', retryable: false },
        { id: 'stage_c', retryable: true, maxRounds: 1 },
      ],
      runStage: async () => ({ ok: true }),
    })
    const result = await runCase(adapter, { id: 'C8', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('pass')
    expect(result.stages.map((s) => s.stageId)).toEqual(['stage_a', 'stage_b', 'stage_c'])
  })

  it('judge scores appear in stage result (stub mode)', async () => {
    const adapter = makeAdapter({
      judges: { stage_a: { rubrics: [{ dimension: 'clarity', weight: 1 }] } },
    })
    const result = await runCase(adapter, { id: 'C9', fixture: 'f1' }, { runDir, judgeMode: 'stub' })
    expect(result.stages[0].judge).toMatchObject({ mode: 'stub', scores: { clarity: null } })
  })

  it('metrics present in report — clean pass has fpq=1 and qs=1', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'C10', fixture: 'f1' }, { runDir })
    expect(result.metrics).toMatchObject({ first_pass_quality: 1, quality_score: 1 })
    expect(typeof result.metrics.total_duration_ms).toBe('number')
  })

  it('metrics — rescue has fpq=0 and qs=0.5', async () => {
    let calls = 0
    const adapter = makeAdapter({
      stages: [{ id: 'stage_a', retryable: true, maxRounds: 3 }],
      runStage: async () => { calls++; return { ok: calls >= 2 } },
    })
    const result = await runCase(adapter, { id: 'C11', fixture: 'f1' }, { runDir })
    expect(result.metrics.first_pass_quality).toBe(0)
    expect(result.metrics.quality_score).toBe(0.5)
  })

  it('gates report is always present even when empty policy', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'C12', fixture: 'f1' }, { runDir })
    expect(result.gates).toMatchObject({ passed: true, blocking: [] })
  })

  it('tokens from runStage are forwarded onto stage result', async () => {
    const tokens = { input: 100, output: 50, total: 150, cache_read: 0, cache_creation: 0 }
    const adapter = makeAdapter({ runStage: async () => ({ ok: true, tokens }) })
    const result = await runCase(adapter, { id: 'C13', fixture: 'f1' }, { runDir })
    expect(result.stages[0].tokens).toEqual(tokens)
  })

  it('returns verdict=error when loadCase throws, never propagates the exception', async () => {
    const adapter = makeAdapter({ loadCase: async () => { throw new Error('fixture not found') } })
    const result = await runCase(adapter, { id: 'ERR-01', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('error')
    expect(result.caseId).toBe('ERR-01')
    expect(result.error).toMatch(/fixture not found/)
  })

  it('returns verdict=error when runStage throws, never propagates the exception', async () => {
    const adapter = makeAdapter({ runStage: async () => { throw new Error('stage crash') } })
    const result = await runCase(adapter, { id: 'ERR-02', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('error')
    expect(result.error).toMatch(/stage crash/)
  })

  it('error verdict report has required shape: caseId, stages, gates, metrics', async () => {
    const adapter = makeAdapter({ loadCase: async () => { throw new Error('boom') } })
    const result = await runCase(adapter, { id: 'ERR-03', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('error')
    expect(result.caseId).toBe('ERR-03')
    expect(Array.isArray(result.stages)).toBe(true)
    expect(result.gates).toBeDefined()
    expect(result.metrics).toBeDefined()
  })

  it('caseCtx from loadCase is passed to each runStage call', async () => {
    const received = []
    const adapter = makeAdapter({
      loadCase: async () => ({ secretKey: 'abc' }),
      runStage: async ({ caseCtx }) => { received.push(caseCtx); return { ok: true } },
    })
    await runCase(adapter, { id: 'C14', fixture: 'f1' }, { runDir })
    expect(received[0]).toEqual({ secretKey: 'abc' })
  })

  // Issue #4: adapter contract — loadCase receives { caseDef, fixtureDir, runDir }
  it('loadCase receives { caseDef, fixtureDir, runDir }', async () => {
    let receivedArg
    const adapter = makeAdapter({
      loadCase: async (arg) => { receivedArg = arg; return {} },
    })
    await runCase(adapter, { id: 'C_LC', fixture: '/my/fixture' }, { runDir, fixtureDir: '/my/fixture' })
    expect(receivedArg).toMatchObject({ caseDef: { id: 'C_LC' }, fixtureDir: '/my/fixture', runDir })
  })

  // Issue #1: raw.judge forwarding
  it('raw.judge from runStage is used when judgeMode is not stub', async () => {
    const fakeJudge = { scores: { clarity: 0.8 }, overall: null, rationale: 'well structured' }
    const adapter = makeAdapter({
      runStage: async () => ({ ok: true, judge: fakeJudge }),
    })
    const result = await runCase(adapter, { id: 'C15', fixture: 'f1' }, { runDir, judgeMode: 'dispatch' })
    expect(result.stages[0].judge).toEqual(fakeJudge)
  })

  it('raw.judge from runStage is ignored when judgeMode is stub', async () => {
    const fakeJudge = { scores: { clarity: 0.8 }, overall: null, rationale: 'well structured' }
    const adapter = makeAdapter({
      runStage: async () => ({ ok: true, judge: fakeJudge }),
    })
    const result = await runCase(adapter, { id: 'C16', fixture: 'f1' }, { runDir, judgeMode: 'stub' })
    expect(result.stages[0].judge).not.toEqual(fakeJudge)
    expect(result.stages[0].judge.mode).toBe('stub')
  })

  // Issue #3: caseDef.max_rounds override
  it('caseDef.max_rounds overrides stageDef.maxRounds', async () => {
    let calls = 0
    const adapter = makeAdapter({
      stages: [{ id: 'stage_a', retryable: true, maxRounds: 5 }],
      runStage: async () => { calls++; return { ok: false } },
    })
    const result = await runCase(adapter, { id: 'C17', fixture: 'f1', max_rounds: 2 }, { runDir })
    expect(calls).toBe(2)
    expect(result.stages[0].maxRounds).toBe(2)
    expect(result.stages[0].exhausted).toBe(true)
  })

  // Issue #2: transcript writing
  it('writes eval/transcript.json to runDir containing caseId and stage entries', async () => {
    const adapter = makeAdapter({
      runStage: async () => ({ ok: true, toolCalls: [{ name: 'Read', args: {} }] }),
    })
    await runCase(adapter, { id: 'TRAN-01', fixture: 'f1' }, { runDir })
    const transcriptPath = join(runDir, 'eval', 'transcript.json')
    expect(existsSync(transcriptPath)).toBe(true)
    const transcript = JSON.parse(readFileSync(transcriptPath, 'utf8'))
    expect(transcript.caseId).toBe('TRAN-01')
    expect(Array.isArray(transcript.stages)).toBe(true)
    expect(transcript.stages[0]).toMatchObject({ stageId: 'stage_a', round: 1 })
    expect(transcript.stages[0].toolCalls).toEqual([{ name: 'Read', args: {} }])
  })

  it('writes transcript.json even when runStage returns no toolCalls', async () => {
    const adapter = makeAdapter()
    await runCase(adapter, { id: 'TRAN-02', fixture: 'f1' }, { runDir })
    const transcript = JSON.parse(readFileSync(join(runDir, 'eval', 'transcript.json'), 'utf8'))
    expect(transcript.stages[0].toolCalls).toBeUndefined()
  })

  it('transcript.json includes durationMs for each stage', async () => {
    const adapter = makeAdapter({
      runStage: async () => ({ ok: true, durationMs: 42 }),
    })
    await runCase(adapter, { id: 'DUR-01', fixture: 'f1' }, { runDir })
    const transcript = JSON.parse(readFileSync(join(runDir, 'eval', 'transcript.json'), 'utf8'))
    expect(typeof transcript.stages[0].durationMs).toBe('number')
    expect(transcript.stages[0].durationMs).toBeGreaterThanOrEqual(0)
  })

  it('blocking gate on stage_a prevents stage_b from running (early exit)', async () => {
    const stageRuns = []
    const adapter = makeAdapter({
      stages: [
        { id: 'stage_a', retryable: false },
        { id: 'stage_b', retryable: false },
      ],
      guardrails: { stage_a: [failGuardrail('hard_gate', 'gate failed')] },
      gates: { stage_a: ['hard_gate'] },
      runStage: async ({ stageId }) => { stageRuns.push(stageId); return { ok: true } },
    })
    const result = await runCase(adapter, { id: 'EARLY-01', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('fail')
    expect(stageRuns).not.toContain('stage_b')
    expect(result.stages).toHaveLength(1) // only stage_a was emitted
  })

  it('non-blocking guardrail failure on stage_a still lets stage_b run', async () => {
    const stageRuns = []
    const adapter = makeAdapter({
      stages: [
        { id: 'stage_a', retryable: false },
        { id: 'stage_b', retryable: false },
      ],
      // stage_a has a failing guardrail but no gate entry — observability only
      guardrails: { stage_a: [failGuardrail('obs_check', 'flaky')] },
      runStage: async ({ stageId }) => { stageRuns.push(stageId); return { ok: true } },
    })
    const result = await runCase(adapter, { id: 'OBS-01', fixture: 'f1' }, { runDir })
    expect(stageRuns).toContain('stage_b')
  })

  it('cost_usd from runStage is forwarded to stage result and summed in metrics', async () => {
    let stageNum = 0
    const adapter = makeAdapter({
      stages: [{ id: 'stage_a', retryable: false }, { id: 'stage_b', retryable: false }],
      runStage: async () => { stageNum++; return { ok: true, cost_usd: stageNum * 0.10 } },
    })
    const result = await runCase(adapter, { id: 'COST-01', fixture: 'f1' }, { runDir })
    expect(result.stages[0].cost_usd).toBeCloseTo(0.10, 10)
    expect(result.stages[1].cost_usd).toBeCloseTo(0.20, 10)
    expect(result.metrics.total_cost_usd).toBeCloseTo(0.30, 10)
  })

  it('cost_usd auto-estimated from tokens + model when cost_usd not provided', async () => {
    const tokens = { input: 1_000_000, output: 0, cache_read: 0, cache_creation: 0 }
    const adapter = makeAdapter({
      runStage: async () => ({ ok: true, tokens, model: 'claude-sonnet-4-6' }),
    })
    const result = await runCase(adapter, { id: 'COST-EST', fixture: 'f1' }, { runDir })
    // sonnet input: $3/M → 1M input tokens = $3.00
    expect(result.stages[0].cost_usd).toBeCloseTo(3.00, 3)
    expect(result.metrics.total_cost_usd).toBeCloseTo(3.00, 3)
  })

  it('stageDef.maxRounds is used when caseDef.max_rounds is not set', async () => {
    let calls = 0
    const adapter = makeAdapter({
      stages: [{ id: 'stage_a', retryable: true, maxRounds: 3 }],
      runStage: async () => { calls++; return { ok: false } },
    })
    await runCase(adapter, { id: 'C18', fixture: 'f1' }, { runDir })
    expect(calls).toBe(3)
  })

  // Issue #4: regression_match
  it('regression_match is true when actual verdict matches expected_verdict', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'C19', fixture: 'f1', expected_verdict: 'pass' }, { runDir })
    expect(result.verdict).toBe('pass')
    expect(result.regression_match).toBe(true)
  })

  it('regression_match is false when actual verdict does not match expected_verdict', async () => {
    const adapter = makeAdapter({ runStage: async () => ({ ok: false }) })
    const result = await runCase(adapter, { id: 'C20', fixture: 'f1', expected_verdict: 'pass' }, { runDir })
    expect(result.verdict).toBe('fail')
    expect(result.regression_match).toBe(false)
  })

  it('regression_match is undefined when expected_verdict is not specified', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'C21', fixture: 'f1' }, { runDir })
    expect(result.regression_match).toBeUndefined()
  })

  it('featureId from caseDef.id is forwarded to each runStage call', async () => {
    const received = []
    const adapter = makeAdapter({
      runStage: async ({ featureId }) => { received.push(featureId); return { ok: true } },
    })
    await runCase(adapter, { id: 'FEAT-01', fixture: 'f1' }, { runDir })
    expect(received[0]).toBe('FEAT-01')
  })

  // Task 2: featureId / phaseId / expectedDir metadata preservation
  it('featureId on result defaults to caseDef.id when no explicit featureId', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'FEAT-02', fixture: 'f1' }, { runDir })
    expect(result.featureId).toBe('FEAT-02')
  })

  it('featureId on result falls back to caseDef.id when featureId is empty', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'FEAT-02B', featureId: '', fixture: 'f1' }, { runDir })
    expect(result.featureId).toBe('FEAT-02B')
  })

  it('featureId on result falls back to caseDef.id when featureId is whitespace-only', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'FEAT-02C', featureId: '   ', fixture: 'f1' }, { runDir })
    expect(result.featureId).toBe('FEAT-02C')
  })

  it('featureId on result uses caseDef.featureId when provided', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'BCFR-3801-phase3', featureId: 'BCFR-3801', fixture: 'f1' }, { runDir })
    expect(result.featureId).toBe('BCFR-3801')
  })

  it('caseDef.featureId is forwarded to runStage instead of caseDef.id', async () => {
    const received = []
    const adapter = makeAdapter({
      runStage: async ({ featureId }) => { received.push(featureId); return { ok: true } },
    })
    await runCase(adapter, { id: 'BCFR-3801-phase3', featureId: 'BCFR-3801', fixture: 'f1' }, { runDir })
    expect(received[0]).toBe('BCFR-3801')
  })

  it('top-level case report preserves phaseId and expectedDir when provided', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, {
      id: 'BCFR-3801-phase3',
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      expectedDir: '/fixtures/bcfr-3801',
      fixture: 'f1',
    }, { runDir })
    expect(result.featureId).toBe('BCFR-3801')
    expect(result.phaseId).toBe('phase3')
    expect(result.expectedDir).toBe('/fixtures/bcfr-3801')
  })

  it('phaseId and expectedDir absent from result when not in caseDef', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, { id: 'C-NOMETA', fixture: 'f1' }, { runDir })
    expect(result.phaseId).toBeUndefined()
    expect(result.expectedDir).toBeUndefined()
  })

  it('phaseId and expectedDir are omitted when blank or null', async () => {
    const adapter = makeAdapter()
    const result = await runCase(adapter, {
      id: 'C-BADMETA',
      fixture: 'f1',
      phaseId: '   ',
      expectedDir: null,
    }, { runDir })
    expect(result.phaseId).toBeUndefined()
    expect(result.expectedDir).toBeUndefined()
    expect('phaseId' in result).toBe(false)
    expect('expectedDir' in result).toBe(false)
  })

  it('error-path report preserves featureId, phaseId, and expectedDir', async () => {
    const adapter = makeAdapter({ loadCase: async () => { throw new Error('boom') } })
    const result = await runCase(adapter, {
      id: 'BCFR-3801-phase3',
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      expectedDir: '/fixtures/bcfr-3801',
      fixture: 'f1',
    }, { runDir })
    expect(result.verdict).toBe('error')
    expect(result.featureId).toBe('BCFR-3801')
    expect(result.phaseId).toBe('phase3')
    expect(result.expectedDir).toBe('/fixtures/bcfr-3801')
  })

  it('error-path featureId falls back to caseDef.id when no explicit featureId', async () => {
    const adapter = makeAdapter({ loadCase: async () => { throw new Error('boom') } })
    const result = await runCase(adapter, { id: 'ERR-META', fixture: 'f1' }, { runDir })
    expect(result.verdict).toBe('error')
    expect(result.featureId).toBe('ERR-META')
  })

  // Task 2: raw.evaluation and raw.model forwarding
  it('raw.evaluation is forwarded onto stage result when present', async () => {
    const evalPayload = { score: 0.9, rationale: 'looks good' }
    const adapter = makeAdapter({
      runStage: async () => ({ ok: true, evaluation: evalPayload }),
    })
    const result = await runCase(adapter, { id: 'EVAL-01', fixture: 'f1' }, { runDir })
    expect(result.stages[0].evaluation).toEqual(evalPayload)
  })

  it('evaluation is absent from stage result when raw has no evaluation', async () => {
    const adapter = makeAdapter({ runStage: async () => ({ ok: true }) })
    const result = await runCase(adapter, { id: 'EVAL-02', fixture: 'f1' }, { runDir })
    expect(result.stages[0].evaluation).toBeUndefined()
    expect('evaluation' in result.stages[0]).toBe(false)
  })

  it('evaluation is absent from stage result when raw evaluation is null', async () => {
    const adapter = makeAdapter({ runStage: async () => ({ ok: true, evaluation: null }) })
    const result = await runCase(adapter, { id: 'EVAL-03', fixture: 'f1' }, { runDir })
    expect(result.stages[0].evaluation).toBeUndefined()
    expect('evaluation' in result.stages[0]).toBe(false)
  })

  it('raw.model is forwarded onto stage result when present', async () => {
    const adapter = makeAdapter({
      runStage: async () => ({ ok: true, model: 'claude-sonnet-4-6' }),
    })
    const result = await runCase(adapter, { id: 'MODEL-01', fixture: 'f1' }, { runDir })
    expect(result.stages[0].model).toBe('claude-sonnet-4-6')
  })

  it('model is absent from stage result when raw has no model', async () => {
    const adapter = makeAdapter({ runStage: async () => ({ ok: true }) })
    const result = await runCase(adapter, { id: 'MODEL-02', fixture: 'f1' }, { runDir })
    expect(result.stages[0].model).toBeUndefined()
    expect('model' in result.stages[0]).toBe(false)
  })

  it('model is absent from stage result when raw model is null or blank', async () => {
    const nullAdapter = makeAdapter({ runStage: async () => ({ ok: true, model: null }) })
    const blankAdapter = makeAdapter({ runStage: async () => ({ ok: true, model: '   ' }) })

    const nullResult = await runCase(nullAdapter, { id: 'MODEL-03', fixture: 'f1' }, { runDir })
    const blankResult = await runCase(blankAdapter, { id: 'MODEL-04', fixture: 'f1' }, { runDir })

    expect(nullResult.stages[0].model).toBeUndefined()
    expect(blankResult.stages[0].model).toBeUndefined()
    expect('model' in nullResult.stages[0]).toBe(false)
    expect('model' in blankResult.stages[0]).toBe(false)
  })

  it('selects guardrails by caseCtx.phaseId and passes logical case identities', async () => {
    let receivedCtx = null
    const adapter = makeAdapter({
      stages: [{ id: 'phase_under_test', retryable: false }],
      loadCase: async () => ({
        featureId: 'BCFR-3801',
        phaseId: 'phase6',
        expectedDir: '/fixtures/BCFR-3801/phases/phase6/expected',
      }),
      runStage: async () => ({
        ok: true,
        evaluation: {
          phaseId: 'phase6',
          validators: [],
          quantitative: null,
          artifact_paths: [],
          notes: [],
        },
      }),
      guardrails: {
        phase6: [{
          id: 'coverage_match_top',
          check: async (ctx) => {
            receivedCtx = ctx
            return { ok: true }
          },
        }],
      },
    })

    const result = await runCase(adapter, {
      id: 'BCFR-3801-phase6',
      featureId: 'BCFR-3801',
      phaseId: 'phase6',
      expectedDir: '/fixtures/BCFR-3801/phases/phase6/expected',
      fixture: 'f1',
    }, { runDir })

    expect(result.verdict).toBe('pass')
    expect(result.stages[0].guardrails).toEqual([{ id: 'coverage_match_top', ok: true }])
    expect(receivedCtx).toEqual({
      runDir,
      caseId: 'BCFR-3801-phase6',
      featureId: 'BCFR-3801',
      phaseId: 'phase6',
      expectedDir: '/fixtures/BCFR-3801/phases/phase6/expected',
    })
  })
})
