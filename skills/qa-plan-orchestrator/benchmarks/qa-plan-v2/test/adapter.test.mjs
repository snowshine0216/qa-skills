import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runBatch } from '../../../../../lib/eval-harness/runBatch.mjs'

// Scope: unit test for score normalization and dispatch wiring only.
// spawnLlmGrader is a true I/O boundary (spawns subprocess) — mocked by convention.
// PHASE_EVALUATORS and GUARDRAILS require live orchestrator subprocess + fixture filesystem;
// they are mocked here to isolate the adapter's normalization and routing logic.
// A companion integration test with real fixtures should be added before live pipeline use.
const mocks = vi.hoisted(() => {
  const state = {
    graderResultsByFeature: {},
    phase4aEvaluate: vi.fn(async () => ({
      missing: false,
      validators: [{ id: 'draft_present', ok: true }],
    })),
    spawnLlmGrader: vi.fn(async ({ featureId }) => state.graderResultsByFeature[featureId] ?? {
      scores: {},
      rationale: '',
    }),
  }
  return state
})

vi.mock('../lib/llmGrader.mjs', () => ({
  spawnLlmGrader: mocks.spawnLlmGrader,
}))

vi.mock('../perPhase/index.mjs', () => ({
  PHASE_EVALUATORS: {
    phase4a: { evaluate: mocks.phase4aEvaluate },
  },
}))

vi.mock('../lib/guardrails.mjs', () => ({
  GUARDRAILS: {
    phase_3_coverage_mapping: [
      { id: 'ledger_exists', check: async () => ({ ok: true }) },
      { id: 'all_sections_present', check: async () => ({ ok: true }) },
    ],
    phase_6_quality_refactor: [
      { id: 'xmind_hierarchy', check: async () => ({ ok: true }) },
      { id: 'executable_steps', check: async () => ({ ok: true }) },
      { id: 'final_layering', check: async () => ({ ok: true }) },
      { id: 'e2e_minimum', check: async () => ({ ok: true }) },
    ],
  },
}))

describe('qa-plan eval adapter dispatch grading', () => {
  let runRoot

  beforeEach(() => {
    runRoot = mkdtempSync(join(tmpdir(), 'qa-plan-adapter-'))
    mocks.graderResultsByFeature = {
      'CASE-1': {
        scores: {
          scenario_concreteness: 5,
          expected_result_specificity: 3,
        },
        rationale: 'Case 1 is mostly concrete.',
      },
      'CASE-2': {
        scores: {
          scenario_concreteness: 4,
          expected_result_specificity: 2,
        },
        rationale: 'Case 2 needs sharper expected results.',
      },
    }
    mocks.phase4aEvaluate.mockClear()
    mocks.spawnLlmGrader.mockClear()
    vi.resetModules()
    process.env.ENABLE_LLM_GRADER = 'true'
  })

  afterEach(() => {
    rmSync(runRoot, { recursive: true, force: true })
    delete process.env.ENABLE_LLM_GRADER
    mocks.graderResultsByFeature = {}
    vi.clearAllMocks()
    vi.resetModules()
  })

  it('normalizes grader scores and preserves aggregate overall_judge in dispatch mode', async () => {
    const { adapter } = await import('../adapter.mjs')
    const report = await runBatch(adapter, [
      { id: 'CASE-1', fixture: 'fixture-1' },
      { id: 'CASE-2', fixture: 'fixture-2' },
    ], {
      runRoot,
      judgeMode: 'dispatch',
      env: { ENABLE_LLM_GRADER: 'true' },
      concurrency: 1,
      cleanup: true,
    })

    const case1 = report.cases.find((entry) => entry.caseId === 'CASE-1')
    const case2 = report.cases.find((entry) => entry.caseId === 'CASE-2')
    const phase4aCase1 = case1.stages.find((stage) => stage.stageId === 'phase_4a_subcategory_draft')
    const phase4aCase2 = case2.stages.find((stage) => stage.stageId === 'phase_4a_subcategory_draft')

    expect(phase4aCase1.judge.scores).toMatchObject({
      scenario_concreteness: 1,
      expected_result_specificity: 0.6,
    })
    expect(phase4aCase2.judge.scores).toMatchObject({
      scenario_concreteness: 0.8,
      expected_result_specificity: 0.4,
    })
    expect(phase4aCase1.judge.overall).toBeCloseTo(0.8, 5)
    expect(phase4aCase2.judge.overall).toBeCloseTo(0.6, 5)

    expect(case1.metrics.overall_judge).toBeCloseTo(0.8, 5)
    expect(case2.metrics.overall_judge).toBeCloseTo(0.6, 5)
    expect(report.aggregate.overall_judge).toBeCloseTo(0.7, 5)
    expect(report.aggregate.judge_mean_by_dimension.scenario_concreteness).toBeCloseTo(0.9, 5)
    expect(report.aggregate.judge_mean_by_dimension.expected_result_specificity).toBeCloseTo(0.5, 5)
    expect(mocks.phase4aEvaluate).toHaveBeenCalledTimes(2)
    expect(mocks.spawnLlmGrader).toHaveBeenCalledTimes(2)
  })

  it('normalizes rubric score=1 to 0.2 (not 1.0)', async () => {
    mocks.graderResultsByFeature = {
      'CASE-MIN': { scores: { scenario_concreteness: 1, expected_result_specificity: 1 }, rationale: '' },
    }
    const { adapter } = await import('../adapter.mjs')
    const report = await runBatch(adapter, [
      { id: 'CASE-MIN', fixture: 'fixture-min' },
    ], {
      runRoot,
      judgeMode: 'dispatch',
      env: { ENABLE_LLM_GRADER: 'true' },
      concurrency: 1,
      cleanup: true,
    })
    const phase4a = report.cases[0].stages.find((s) => s.stageId === 'phase_4a_subcategory_draft')
    expect(phase4a.judge.scores.scenario_concreteness).toBeCloseTo(0.2, 5)
    expect(phase4a.judge.scores.expected_result_specificity).toBeCloseTo(0.2, 5)
  })
})