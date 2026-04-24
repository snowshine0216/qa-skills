import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runBatch } from '../../../../../lib/eval-harness/runBatch.mjs'
import { buildPhaseCases } from '../lib/phaseMatrix.mjs'

const mocks = vi.hoisted(() => {
  const state = {
    graderResultsByFeature: {},
    phaseEvaluate: vi.fn(async () => ({
      missing: false,
      validators: [{ name: 'validator_ok', ok: true, failures: [] }],
      quantitative: null,
      artifact_paths: ['drafts/output.md'],
      notes: [],
    })),
    runEvalPhase: vi.fn(async ({ phaseId }) => ({
      ok: true,
      durationMs: 17,
      tokens: {
        input: 0,
        output: 0,
        total: 0,
        cache_read: 0,
        cache_creation: 0,
      },
      cost_usd: 0,
      model: null,
      producedArtifacts: [],
    })),
    spawnLlmGrader: vi.fn(async ({ featureId }) => state.graderResultsByFeature[featureId] ?? {
      scores: {},
      rationale: '',
    }),
  }
  return state
})

vi.mock('../../../scripts/lib/evalPhaseRunner.mjs', () => ({
  runEvalPhase: mocks.runEvalPhase,
}))

vi.mock('../perPhase/index.mjs', () => ({
  PHASE_EVALUATORS: {
    phase3: { evaluate: mocks.phaseEvaluate },
    phase4a: { evaluate: mocks.phaseEvaluate },
    phase6: { evaluate: mocks.phaseEvaluate },
    phase7: { evaluate: mocks.phaseEvaluate },
  },
}))

vi.mock('../lib/llmGrader.mjs', () => ({
  spawnLlmGrader: mocks.spawnLlmGrader,
}))

vi.mock('../lib/guardrails.mjs', () => ({
  GUARDRAILS: {
    phase3: [],
    phase4a: [],
    phase6: [],
  },
}))

function makePhasePack(root, phaseId) {
  const phaseRoot = join(root, phaseId)
  const inputDir = join(phaseRoot, 'input')
  const expectedDir = join(phaseRoot, 'expected')
  mkdirSync(join(inputDir, 'context'), { recursive: true })
  mkdirSync(join(expectedDir, 'drafts'), { recursive: true })
  writeFileSync(join(inputDir, 'task.json'), JSON.stringify({ feature_id: 'placeholder' }, null, 2) + '\n', 'utf8')
  writeFileSync(join(expectedDir, 'drafts', `qa_plan_${phaseId}_r1.md`), `# ${phaseId}\n`, 'utf8')
  return { inputDir, expectedDir }
}

describe('qa-plan phase-matrix adapter', () => {
  let runRoot
  let fixturesRoot

  beforeEach(() => {
    runRoot = mkdtempSync(join(tmpdir(), 'qa-plan-adapter-run-'))
    fixturesRoot = mkdtempSync(join(tmpdir(), 'qa-plan-adapter-fixtures-'))
    mocks.graderResultsByFeature = {
      'BCFR-3801': {
        scores: {
          scenario_concreteness: 5,
          expected_result_specificity: 3,
        },
        rationale: 'BCFR-3801 is mostly concrete.',
      },
      'BCIN-976': {
        scores: {
          scenario_concreteness: 4,
          expected_result_specificity: 2,
        },
        rationale: 'BCIN-976 needs sharper expected results.',
      },
    }
    mocks.phaseEvaluate.mockClear()
    mocks.runEvalPhase.mockClear()
    mocks.spawnLlmGrader.mockClear()
    vi.clearAllMocks()
    vi.resetModules()
  })

  afterEach(() => {
    rmSync(runRoot, { recursive: true, force: true })
    rmSync(fixturesRoot, { recursive: true, force: true })
    mocks.graderResultsByFeature = {}
    delete process.env.ENABLE_LLM_GRADER
    vi.clearAllMocks()
    vi.resetModules()
  })

  it('loads the canonical 14-case matrix from cases.json', () => {
    const raw = readFileSync(new URL('../cases.json', import.meta.url), 'utf8')
    expect(JSON.parse(raw).cases).toEqual(buildPhaseCases())
  })

  it('derives expectedDir from the sibling fixture pack and preserves phase metadata', async () => {
    const { adapter } = await import('../adapter.mjs')
    const phase3 = makePhasePack(fixturesRoot, 'phase3')
    const caseDef = {
      id: 'BCFR-3801-phase3',
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      fixture: phase3.inputDir,
      expectedDir: phase3.expectedDir,
      expected_verdict: 'pass',
    }

    await expect(adapter.loadCase({
      caseDef: {
        ...caseDef,
        fixture: join(fixturesRoot, 'missing', 'input'),
      },
      fixtureDir: undefined,
      runDir: runRoot,
    })).rejects.toThrow(/fixture/i)

    const caseCtx = await adapter.loadCase({
      caseDef,
      fixtureDir: phase3.inputDir,
      runDir: runRoot,
    })

    expect(caseCtx).toEqual({
      featureId: 'BCFR-3801',
      phaseId: 'phase3',
      expectedDir: phase3.expectedDir,
    })
  })

  it('rejects case definitions whose expectedDir does not match the sibling fixture pack', async () => {
    const { adapter } = await import('../adapter.mjs')
    const phase3 = makePhasePack(fixturesRoot, 'phase3')

    await expect(adapter.loadCase({
      caseDef: {
        id: 'BCFR-3801-phase3',
        featureId: 'BCFR-3801',
        phaseId: 'phase3',
        fixture: phase3.inputDir,
        expectedDir: join(fixturesRoot, 'phase3', 'wrong-expected'),
      },
      fixtureDir: phase3.inputDir,
      runDir: runRoot,
    })).rejects.toThrow(/expectedDir mismatch/)
  })

  it('returns a failure evaluation when asked to run an unknown stage', async () => {
    const { adapter } = await import('../adapter.mjs')

    const result = await adapter.runStage({
      stageId: 'phase3',
      runDir: runRoot,
      caseCtx: {
        featureId: 'BCFR-3801',
        phaseId: 'phase3',
        expectedDir: join(fixturesRoot, 'phase3', 'expected'),
      },
    })

    expect(result).toMatchObject({
      ok: false,
      durationMs: null,
      judge: null,
      evaluation: {
        phaseId: 'phase3',
        validators: [],
        quantitative: null,
        artifact_paths: [],
        notes: ['phase execution failed: unknown stage: phase3'],
      },
    })
  })

  it('returns a failure stage when phase execution fails before evaluation runs', async () => {
    const { adapter, PHASE_UNDER_TEST_STAGE_ID } = await import('../adapter.mjs')
    const phase3 = makePhasePack(fixturesRoot, 'phase3')
    mocks.runEvalPhase.mockResolvedValueOnce({
      ok: false,
      durationMs: 19,
      tokens: {
        input: 3,
        output: 1,
        total: 4,
        cache_read: 0,
        cache_creation: 0,
      },
      cost_usd: 0.12,
      model: 'claude-sonnet-4-6',
      error: 'phase subprocess failed',
    })

    const result = await adapter.runStage({
      stageId: PHASE_UNDER_TEST_STAGE_ID,
      runDir: runRoot,
      caseCtx: {
        featureId: 'BCFR-3801',
        phaseId: 'phase3',
        expectedDir: phase3.expectedDir,
      },
    })

    expect(result).toMatchObject({
      ok: false,
      durationMs: 19,
      cost_usd: 0.12,
      model: 'claude-sonnet-4-6',
      evaluation: {
        phaseId: 'phase3',
        validators: [],
        quantitative: null,
        artifact_paths: [],
        notes: ['phase execution failed: phase subprocess failed'],
      },
    })
    expect(result.tokens).toEqual({
      input: 3,
      output: 1,
      total: 4,
      cache_read: 0,
      cache_creation: 0,
    })
    expect(mocks.phaseEvaluate).not.toHaveBeenCalled()
  })

  it('returns a failure stage when no evaluator exists for the requested phase', async () => {
    const { adapter, PHASE_UNDER_TEST_STAGE_ID } = await import('../adapter.mjs')
    const phase5a = makePhasePack(fixturesRoot, 'phase5a')

    const result = await adapter.runStage({
      stageId: PHASE_UNDER_TEST_STAGE_ID,
      runDir: runRoot,
      caseCtx: {
        featureId: 'BCFR-3801',
        phaseId: 'phase5a',
        expectedDir: phase5a.expectedDir,
      },
    })

    expect(result).toMatchObject({
      ok: false,
      durationMs: 17,
      evaluation: {
        phaseId: 'phase5a',
        validators: [],
        quantitative: null,
        artifact_paths: [],
        notes: ['phase execution failed: No evaluator for phase5a'],
      },
    })
  })

  it('copies expected artifacts into runDir before evaluator execution', async () => {
    const { adapter, PHASE_UNDER_TEST_STAGE_ID } = await import('../adapter.mjs')
    const phase3 = makePhasePack(fixturesRoot, 'phase3')
    mocks.phaseEvaluate.mockImplementationOnce(async ({ runDir: evaluatorRunDir, expectedDir }) => {
      expect(expectedDir).toBe(phase3.expectedDir)
      expect(readFileSync(join(evaluatorRunDir, 'expected', 'drafts', 'qa_plan_phase3_r1.md'), 'utf8')).toBe('# phase3\n')
      return {
        missing: false,
        validators: [{ name: 'validator_ok', ok: true, failures: [] }],
        quantitative: null,
        artifact_paths: ['drafts/qa_plan_phase3_r1.md'],
        notes: [],
      }
    })

    const result = await adapter.runStage({
      stageId: PHASE_UNDER_TEST_STAGE_ID,
      runDir: runRoot,
      caseCtx: {
        featureId: 'BCFR-3801',
        phaseId: 'phase3',
        expectedDir: phase3.expectedDir,
      },
    })

    expect(result.ok).toBe(true)
    expect(result.evaluation.artifact_paths).toEqual(['drafts/qa_plan_phase3_r1.md'])
  })

  it('uses one stable stageId while phase reporting keys off evaluation.phaseId', async () => {
    const { adapter, PHASE_UNDER_TEST_STAGE_ID } = await import('../adapter.mjs')
    const phase4a = makePhasePack(join(fixturesRoot, 'BCFR-3801'), 'phase4a')
    const phase6 = makePhasePack(join(fixturesRoot, 'BCIN-976'), 'phase6')

    const report = await runBatch(adapter, [
      {
        id: 'BCFR-3801-phase4a',
        featureId: 'BCFR-3801',
        phaseId: 'phase4a',
        fixture: phase4a.inputDir,
        expectedDir: phase4a.expectedDir,
        expected_verdict: 'pass',
      },
      {
        id: 'BCIN-976-phase6',
        featureId: 'BCIN-976',
        phaseId: 'phase6',
        fixture: phase6.inputDir,
        expectedDir: phase6.expectedDir,
        expected_verdict: 'pass',
      },
    ], {
      runRoot,
      judgeMode: 'dispatch',
      env: { ENABLE_LLM_GRADER: 'true' },
      concurrency: 1,
      cleanup: true,
    })

    const case1 = report.cases.find((entry) => entry.caseId === 'BCFR-3801-phase4a')
    const case2 = report.cases.find((entry) => entry.caseId === 'BCIN-976-phase6')
    const stage1 = case1.stages[0]
    const stage2 = case2.stages[0]

    expect(stage1.stageId).toBe(PHASE_UNDER_TEST_STAGE_ID)
    expect(stage2.stageId).toBe(PHASE_UNDER_TEST_STAGE_ID)
    expect(stage1.evaluation.phaseId).toBe('phase4a')
    expect(stage2.evaluation.phaseId).toBe('phase6')

    expect(mocks.runEvalPhase).toHaveBeenNthCalledWith(1, expect.objectContaining({
      phaseId: 'phase4a',
      featureId: 'BCFR-3801',
    }))
    expect(mocks.runEvalPhase).toHaveBeenNthCalledWith(2, expect.objectContaining({
      phaseId: 'phase6',
      featureId: 'BCIN-976',
    }))
    expect(mocks.phaseEvaluate).toHaveBeenNthCalledWith(1, expect.objectContaining({
      expectedDir: phase4a.expectedDir,
    }))
    expect(mocks.phaseEvaluate).toHaveBeenNthCalledWith(2, expect.objectContaining({
      expectedDir: phase6.expectedDir,
    }))

    expect(stage1.judge.scores).toMatchObject({
      scenario_concreteness: 1,
      expected_result_specificity: 0.6,
    })
    expect(stage2.judge.scores).toMatchObject({
      scenario_concreteness: 0.8,
      expected_result_specificity: 0.4,
    })
    expect(stage1.judge.overall).toBeCloseTo(0.8, 5)
    expect(stage2.judge.overall).toBeCloseTo(0.6, 5)
    expect(case1.metrics.overall_judge).toBeCloseTo(0.8, 5)
    expect(case2.metrics.overall_judge).toBeCloseTo(0.6, 5)
    expect(report.aggregate.overall_judge).toBeCloseTo(0.7, 5)
    expect(report.aggregate.phase_breakdown.phase4a.count).toBe(1)
    expect(report.aggregate.phase_breakdown.phase6.count).toBe(1)
    expect(report.aggregate.phase_breakdown.phase4a.pass_rate).toBe(1)
    expect(report.aggregate.phase_breakdown.phase6.pass_rate).toBe(1)
  })
})
