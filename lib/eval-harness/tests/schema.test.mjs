import { describe, it, expect } from 'vitest'
import {
  validateCaseDef,
  validateStageResult,
  validateAdapterSpec,
  validateCaseReport,
  validateBatchReport,
} from '../schema.mjs'

describe('validateCaseDef', () => {
  it('accepts a minimal well-formed case', () => {
    const { ok, errors } = validateCaseDef({ id: 'BCIN-7289', fixture: 'fixtures/BCIN-7289' })
    expect(ok).toBe(true)
    expect(errors).toEqual([])
  })

  it('accepts tags, suite, expected_verdict, max_rounds override', () => {
    const { ok } = validateCaseDef({
      id: 'NEG-0001',
      fixture: 'fixtures/NEG-0001',
      tags: ['negative', 'no_test_surface'],
      suite: 'regression',
      expected_verdict: 'fail',
      max_rounds: 1,
    })
    expect(ok).toBe(true)
  })

  it('rejects missing id', () => {
    const { ok, errors } = validateCaseDef({ fixture: 'fixtures/BCIN-7289' })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/id/)
  })

  it('rejects unknown suite', () => {
    const { ok, errors } = validateCaseDef({ id: 'X', fixture: 'f', suite: 'random' })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/suite/)
  })

  it('rejects non-string id', () => {
    const { ok, errors } = validateCaseDef({ id: 123, fixture: 'f' })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/id/)
  })

  it('rejects max_rounds of 0', () => {
    const { ok, errors } = validateCaseDef({ id: 'X', fixture: 'f', max_rounds: 0 })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/max_rounds/)
  })

  it('rejects negative max_rounds', () => {
    const { ok, errors } = validateCaseDef({ id: 'X', fixture: 'f', max_rounds: -3 })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/max_rounds/)
  })
})

describe('validateStageResult', () => {
  const base = {
    stageId: 'phase_3_coverage_mapping',
    round: 1,
    ok: true,
    durationMs: 2400,
    guardrails: [{ id: 'ledger_exists', ok: true }],
  }

  it('accepts a minimal stage result', () => {
    expect(validateStageResult(base)).toEqual({ ok: true, errors: [] })
  })

  it('rejects round < 1', () => {
    const { ok, errors } = validateStageResult({ ...base, round: 0 })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/round/)
  })

  it('rejects missing guardrails array', () => {
    const { guardrails: _drop, ...rest } = base
    const { ok, errors } = validateStageResult(rest)
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/guardrails/)
  })

  it('accepts optional cost_usd ≥ 0 on stage result', () => {
    expect(validateStageResult({ ...base, cost_usd: 0.05 }).ok).toBe(true)
    expect(validateStageResult({ ...base, cost_usd: 0 }).ok).toBe(true)
  })

  it('rejects negative cost_usd on stage result', () => {
    const { ok, errors } = validateStageResult({ ...base, cost_usd: -0.01 })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/cost_usd/)
  })

  it('accepts optional judge block with escape hatch score', () => {
    const { ok } = validateStageResult({
      ...base,
      judge: { scores: { concreteness: 'unknown', breadth: 0.8 }, overall: 0.4, rationale: 'r' },
    })
    expect(ok).toBe(true)
  })
})

describe('validateAdapterSpec', () => {
  const mk = (overrides = {}) => ({
    name: 'qa-plan-orchestrator',
    version: '1.0.0',
    stages: [{ id: 'phase_3_coverage_mapping', retryable: true, maxRounds: 3 }],
    loadCase: async () => {},
    runStage: async () => ({}),
    guardrails: { phase_3_coverage_mapping: [] },
    judges: {},
    gates: { phase_3_coverage_mapping: [] },
    ...overrides,
  })

  it('accepts a minimal adapter', () => {
    expect(validateAdapterSpec(mk()).ok).toBe(true)
  })

  it('rejects missing name', () => {
    const spec = mk()
    delete spec.name
    const { ok, errors } = validateAdapterSpec(spec)
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/name/)
  })

  it('rejects stages that are not an array', () => {
    const { ok, errors } = validateAdapterSpec(mk({ stages: null }))
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/stages/)
  })

  it('rejects duplicate stage ids', () => {
    const dup = {
      stages: [
        { id: 'phase_3', retryable: false, maxRounds: 1 },
        { id: 'phase_3', retryable: false, maxRounds: 1 },
      ],
    }
    const { ok, errors } = validateAdapterSpec(mk(dup))
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/duplicate/i)
  })

  it('rejects runStage that is not a function', () => {
    const { ok } = validateAdapterSpec(mk({ runStage: 'nope' }))
    expect(ok).toBe(false)
  })

  it('rejects gate referencing unknown stage', () => {
    const { ok, errors } = validateAdapterSpec(mk({ gates: { unknown_stage: ['g1'] } }))
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/unknown_stage/)
  })

  it('rejects judges entry that is an array — must be { rubrics: [...] } object', () => {
    const spec = mk({ judges: { phase_3_coverage_mapping: [{ dimension: 'd', rubricPath: 'r', weight: 1 }] } })
    const { ok, errors } = validateAdapterSpec(spec)
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/judges/)
  })

  it('accepts judges entry that is a plain object with rubrics array', () => {
    const spec = mk({ judges: { phase_3_coverage_mapping: { rubrics: [{ dimension: 'd', rubricPath: 'r', weight: 1 }] } } })
    const { ok } = validateAdapterSpec(spec)
    expect(ok).toBe(true)
  })
})

describe('validateCaseReport', () => {
  const base = {
    caseId: 'BCIN-7289',
    verdict: 'pass',
    stages: [
      { stageId: 'phase_3', round: 1, ok: true, durationMs: 10, guardrails: [] },
    ],
    metrics: {
      first_pass_quality: 1,
      quality_score: 1,
      total_duration_ms: 10,
      total_tokens: { input: 0, output: 0, total: 0 },
    },
  }

  it('accepts a well-formed pass', () => {
    expect(validateCaseReport(base).ok).toBe(true)
  })

  it('rejects unknown verdict', () => {
    const { ok, errors } = validateCaseReport({ ...base, verdict: 'maybe' })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/verdict/)
  })

  it('rejects first_pass_quality out of [0,1]', () => {
    const { ok } = validateCaseReport({ ...base, metrics: { ...base.metrics, first_pass_quality: 1.5 } })
    expect(ok).toBe(false)
  })

  it('accepts overall_judge in [0,1]', () => {
    const { ok } = validateCaseReport({ ...base, metrics: { ...base.metrics, overall_judge: 0.78, total_cost_usd: 0 } })
    expect(ok).toBe(true)
  })

  it('accepts overall_judge: null', () => {
    const { ok } = validateCaseReport({ ...base, metrics: { ...base.metrics, overall_judge: null, total_cost_usd: 0 } })
    expect(ok).toBe(true)
  })

  it('rejects overall_judge out of [0,1]', () => {
    const { ok, errors } = validateCaseReport({ ...base, metrics: { ...base.metrics, overall_judge: 1.5, total_cost_usd: 0 } })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/overall_judge/)
  })

  it('accepts total_cost_usd: 0', () => {
    const { ok } = validateCaseReport({ ...base, metrics: { ...base.metrics, overall_judge: null, total_cost_usd: 0 } })
    expect(ok).toBe(true)
  })

  it('rejects negative total_cost_usd', () => {
    const { ok, errors } = validateCaseReport({ ...base, metrics: { ...base.metrics, total_cost_usd: -1 } })
    expect(ok).toBe(false)
    expect(errors.join(' ')).toMatch(/total_cost_usd/)
  })
})

describe('validateBatchReport', () => {
  it('accepts a valid batch report', () => {
    const report = {
      adapter: 'qa-plan-orchestrator',
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      cases: [],
      aggregate: {
        pass_rate: 0,
        first_pass_quality_mean: 0,
        quality_score_mean: 0,
        rescued_count: 0,
        exhausted_count: 0,
        total_cost_usd: 0,
        p95_latency_ms: 0,
        judge_mean_by_dimension: {},
      },
    }
    expect(validateBatchReport(report).ok).toBe(true)
  })
})
