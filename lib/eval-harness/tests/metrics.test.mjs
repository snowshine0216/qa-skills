import { describe, it, expect } from 'vitest'
import {
  firstPassQuality,
  qualityScore,
  passAtK,
  passCaretK,
  aggregateCaseMetrics,
  aggregateBatchMetrics,
  percentile,
} from '../metrics.mjs'

const stage = (stageId, { round = 1, ok = true, retryable = true, durationMs = 0, tokens = {} } = {}) => ({
  stageId, round, ok, durationMs, retryable,
  tokens: { input: 0, output: 0, total: 0, ...tokens },
  guardrails: [],
})

describe('firstPassQuality', () => {
  it('returns 1 when every retryable stage passed in round 1', () => {
    const stages = [stage('a', { round: 1 }), stage('b', { round: 1 })]
    expect(firstPassQuality(stages)).toBe(1)
  })

  it('returns fraction of retryable stages with round1_ok', () => {
    const stages = [
      stage('a', { round: 1, ok: true }),
      stage('b', { round: 2, ok: true }),  // rescued — NOT first-pass
      stage('c', { round: 1, ok: true }),
      stage('d', { round: 3, ok: false }), // exhausted — NOT first-pass
    ]
    expect(firstPassQuality(stages)).toBe(0.5) // 2/4
  })

  it('ignores non-retryable stages', () => {
    const stages = [
      stage('non_retry', { round: 1, ok: false, retryable: false }),
      stage('retry_ok', { round: 1, ok: true, retryable: true }),
    ]
    expect(firstPassQuality(stages)).toBe(1) // only the retry one counts
  })

  it('returns null when there are no retryable stages', () => {
    expect(firstPassQuality([stage('a', { retryable: false })])).toBe(null)
    expect(firstPassQuality([])).toBe(null)
  })
})

describe('qualityScore', () => {
  it('returns 1 for all clean round-1 passes', () => {
    const stages = [stage('a', { round: 1, ok: true }), stage('b', { round: 1, ok: true })]
    expect(qualityScore(stages)).toBe(1)
  })

  it('penalizes rescues at 0.5', () => {
    const stages = [
      stage('a', { round: 1, ok: true }),   // 1.0
      stage('b', { round: 2, ok: true }),   // 0.5 (rescue)
    ]
    expect(qualityScore(stages)).toBe(0.75) // (1.0 + 0.5)/2
  })

  it('counts exhausted failures as 0', () => {
    const stages = [
      stage('a', { round: 1, ok: true }),   // 1.0
      stage('b', { round: 3, ok: false }),  // 0.0
    ]
    expect(qualityScore(stages)).toBe(0.5)
  })

  it('makes round-3 rescue strictly worse than round-1 pass', () => {
    const clean = [stage('a', { round: 1, ok: true }), stage('b', { round: 1, ok: true })]
    const rescued = [stage('a', { round: 1, ok: true }), stage('b', { round: 3, ok: true })]
    expect(qualityScore(clean)).toBeGreaterThan(qualityScore(rescued))
  })
})

describe('passAtK', () => {
  it('returns 1 when any trial passes', () => {
    expect(passAtK([true, false, false])).toBe(1)
  })
  it('returns 0 when no trial passes', () => {
    expect(passAtK([false, false, false])).toBe(0)
  })
})

describe('passCaretK', () => {
  it('returns 1 when every trial passes', () => {
    expect(passCaretK([true, true, true])).toBe(1)
  })
  it('returns 0 when any trial fails', () => {
    expect(passCaretK([true, false, true])).toBe(0)
  })
})

describe('percentile', () => {
  it('returns the p95 of a small distribution (linear interpolation)', () => {
    const vals = Array.from({ length: 100 }, (_, i) => i + 1) // 1..100
    // rank = 0.95 * 99 = 94.05 → sorted[94] + 0.05 * (sorted[95] - sorted[94]) = 95.05
    expect(percentile(vals, 95)).toBeCloseTo(95.05, 2)
  })
  it('returns null for empty input', () => {
    expect(percentile([], 95)).toBe(null)
  })
  it('returns single value unchanged', () => {
    expect(percentile([42], 99)).toBe(42)
  })
})

describe('aggregateCaseMetrics', () => {
  it('sums tokens + durations + exposes first-pass quality', () => {
    const stages = [
      stage('a', { round: 1, durationMs: 100, tokens: { input: 10, output: 5, total: 15 } }),
      stage('b', { round: 2, durationMs: 200, tokens: { input: 20, output: 10, total: 30 } }),
    ]
    const m = aggregateCaseMetrics(stages)
    expect(m.total_duration_ms).toBe(300)
    expect(m.total_tokens.total).toBe(45)
    expect(m.first_pass_quality).toBe(0.5)
    expect(m.quality_score).toBe(0.75)
  })

  it('computes overall_judge as mean of numeric stage.judge.overall values', () => {
    const stagesWithJudge = [
      { ...stage('a'), judge: { scores: {}, overall: 0.8 } },
      { ...stage('b'), judge: { scores: {}, overall: 0.6 } },
      { ...stage('c'), judge: { scores: {}, overall: null } },
    ]
    const m = aggregateCaseMetrics(stagesWithJudge)
    expect(m.overall_judge).toBeCloseTo(0.7, 5)
  })

  it('returns overall_judge null when no stages have numeric judge.overall', () => {
    const m = aggregateCaseMetrics([stage('a'), stage('b')])
    expect(m.overall_judge).toBe(null)
  })

  it('returns total_cost_usd: 0 when no stage has cost_usd', () => {
    const m = aggregateCaseMetrics([stage('a')])
    expect(m.total_cost_usd).toBe(0)
  })

  it('sums cost_usd from stages into total_cost_usd', () => {
    const stages = [
      { ...stage('a'), cost_usd: 0.10 },
      { ...stage('b'), cost_usd: 0.25 },
      stage('c'),   // no cost_usd — counts as 0
    ]
    const m = aggregateCaseMetrics(stages)
    expect(m.total_cost_usd).toBeCloseTo(0.35, 10)
  })
})

describe('aggregateBatchMetrics', () => {
  const mkCase = (verdict, fpq, qs, dur = 1000, costUsd = 0, overallJudge = null) => ({
    caseId: verdict + '_' + dur,
    verdict,
    stages: [],
    metrics: {
      first_pass_quality: fpq,
      quality_score: qs,
      overall_judge: overallJudge,
      total_duration_ms: dur,
      total_tokens: { input: 0, output: 0, total: 0 },
      total_cost_usd: costUsd,
    },
  })

  it('computes pass_rate, first_pass_quality_mean, p95', () => {
    const cases = [
      mkCase('pass', 1, 1, 100),
      mkCase('pass', 0.5, 0.75, 200),
      mkCase('fail', 0, 0, 1000),
      mkCase('pass', 1, 1, 300),
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.pass_rate).toBe(0.75) // 3/4
    expect(agg.first_pass_quality_mean).toBeCloseTo(0.625, 3)
    expect(agg.quality_score_mean).toBeCloseTo(0.6875, 3)
    expect(agg.p95_latency_ms).toBeGreaterThan(0)
  })

  it('counts rescued and exhausted from stage state', () => {
    const withStages = {
      caseId: 'c',
      verdict: 'pass',
      stages: [
        { stageId: 'a', round: 1, ok: true, durationMs: 0, retryable: true, tokens: {}, guardrails: [] },
        { stageId: 'b', round: 2, ok: true, durationMs: 0, retryable: true, tokens: {}, guardrails: [] },
      ],
      metrics: { first_pass_quality: 0.5, quality_score: 0.75, total_duration_ms: 0, total_tokens: { total: 0 } },
    }
    const agg = aggregateBatchMetrics([withStages])
    expect(agg.rescued_count).toBe(1)
    expect(agg.exhausted_count).toBe(0)
  })

  it('computes cost_mean as average of case total_cost_usd values', () => {
    const cases = [
      mkCase('pass', 1, 1, 100, 0.20),
      mkCase('pass', 1, 1, 200, 0.40),
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.cost_mean).toBeCloseTo(0.30, 5)
  })

  it('computes overall_judge as the mean of case-level overall_judge values', () => {
    const cases = [
      mkCase('pass', 1, 1, 100, 0.20, 0.8),
      mkCase('pass', 1, 1, 200, 0.40, 0.4),
      mkCase('fail', 0, 0, 300, 0.10, null),
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.overall_judge).toBeCloseTo(0.6, 5)
  })

  it('handles empty batch gracefully', () => {
    const agg = aggregateBatchMetrics([])
    expect(agg.pass_rate).toBe(0)
    expect(agg.first_pass_quality_mean).toBe(null)
    expect(agg.overall_judge).toBe(null)
    expect(agg.cost_mean).toBe(null)
    expect(agg.p95_latency_ms).toBe(null)
    expect(agg.suite_breakdown).toEqual({})
    expect(Object.keys(agg.phase_breakdown).sort()).toEqual([...CANONICAL_PHASES].sort())
  })

  // Issue #2: suite_breakdown
  it('suite_breakdown groups pass_rate by suite', () => {
    const cases = [
      { ...mkCase('pass', 1, 1), suite: 'regression' },
      { ...mkCase('fail', 0, 0), suite: 'regression' },
      { ...mkCase('pass', 1, 1), suite: 'capability' },
      { ...mkCase('pass', 1, 1) }, // no suite — omitted from breakdown
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.suite_breakdown).toBeDefined()
    expect(agg.suite_breakdown.regression).toMatchObject({ count: 2, pass_rate: 0.5 })
    expect(agg.suite_breakdown.capability).toMatchObject({ count: 1, pass_rate: 1 })
    expect(Object.keys(agg.suite_breakdown)).not.toContain(undefined)
  })

  it('suite_breakdown is empty object when no cases have suite', () => {
    const cases = [mkCase('pass', 1, 1), mkCase('fail', 0, 0)]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.suite_breakdown).toEqual({})
  })
})

// Task 3: phase_breakdown
const CANONICAL_PHASES = ['phase3', 'phase4a', 'phase4b', 'phase5a', 'phase5b', 'phase6', 'phase7']

function mkPhaseCase(phaseId, verdict, opts = {}) {
  const {
    dur = 1000,
    cost = 0,
    stagesWithTokens = 0,   // how many stages have tokens
    totalStages = 1,
    model = undefined,
    guardrails = [],         // per-stage guardrails
  } = opts
  const stages = Array.from({ length: totalStages }, (_, i) => {
    const hasTokens = i < stagesWithTokens
    return {
      stageId: `stage_${i}`,
      round: 1,
      ok: true,
      durationMs: 0,
      retryable: true,
      tokens: hasTokens ? { input: 10, output: 5, total: 15 } : { input: 0, output: 0, total: 0 },
      cost_usd: cost / totalStages,
      guardrails: guardrails[i] ?? [],
      ...(model ? { model } : {}),
    }
  })
  return {
    caseId: `${phaseId}-${verdict}`,
    phaseId,
    verdict,
    stages,
    metrics: {
      first_pass_quality: verdict === 'pass' ? 1 : 0,
      quality_score: verdict === 'pass' ? 1 : 0,
      total_duration_ms: dur,
      total_cost_usd: cost,
      total_tokens: { input: 0, output: 0, total: stagesWithTokens > 0 ? 15 : 0 },
    },
  }
}

describe('aggregateBatchMetrics phase_breakdown', () => {
  it('produces exactly seven keys in phase_breakdown', () => {
    const cases = CANONICAL_PHASES.map(p => mkPhaseCase(p, 'pass'))
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown).toBeDefined()
    const keys = Object.keys(agg.phase_breakdown)
    expect(keys.sort()).toEqual([...CANONICAL_PHASES].sort())
  })

  it('includes all seven phase keys even when some phases have no cases', () => {
    // Only pass cases for two phases — the rest should still appear with count=0
    const cases = [
      mkPhaseCase('phase3', 'pass'),
      mkPhaseCase('phase4a', 'fail'),
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(Object.keys(agg.phase_breakdown).sort()).toEqual([...CANONICAL_PHASES].sort())
    expect(agg.phase_breakdown.phase5a.count).toBe(0)
  })

  it('computes per-phase count and pass_rate', () => {
    const cases = [
      mkPhaseCase('phase3', 'pass'),
      mkPhaseCase('phase3', 'pass'),
      mkPhaseCase('phase3', 'fail'),
      mkPhaseCase('phase4a', 'pass'),
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase3.count).toBe(3)
    expect(agg.phase_breakdown.phase3.pass_rate).toBeCloseTo(2 / 3, 5)
    expect(agg.phase_breakdown.phase4a.count).toBe(1)
    expect(agg.phase_breakdown.phase4a.pass_rate).toBe(1)
  })

  it('aggregates total_duration_ms per phase', () => {
    const cases = [
      mkPhaseCase('phase5a', 'pass', { dur: 500 }),
      mkPhaseCase('phase5a', 'fail', { dur: 1500 }),
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase5a.total_duration_ms).toBe(2000)
  })

  it('aggregates cost_total per phase', () => {
    const cases = [
      mkPhaseCase('phase6', 'pass', { cost: 0.10 }),
      mkPhaseCase('phase6', 'pass', { cost: 0.30 }),
    ]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase6.cost_total).toBeCloseTo(0.40, 5)
  })

  it('classifies token_coverage as full when all stages have tokens', () => {
    const cases = [mkPhaseCase('phase7', 'pass', { stagesWithTokens: 2, totalStages: 2 })]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase7.token_coverage.full).toBe(1)
    expect(agg.phase_breakdown.phase7.token_coverage.partial).toBe(0)
    expect(agg.phase_breakdown.phase7.token_coverage.none).toBe(0)
  })

  it('classifies token_coverage as none when no stage has tokens', () => {
    const cases = [mkPhaseCase('phase3', 'pass', { stagesWithTokens: 0, totalStages: 2 })]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase3.token_coverage.none).toBe(1)
    expect(agg.phase_breakdown.phase3.token_coverage.full).toBe(0)
  })

  it('classifies token_coverage as partial when some but not all stages have tokens', () => {
    const cases = [mkPhaseCase('phase4b', 'pass', { stagesWithTokens: 1, totalStages: 3 })]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase4b.token_coverage.partial).toBe(1)
    expect(agg.phase_breakdown.phase4b.token_coverage.full).toBe(0)
    expect(agg.phase_breakdown.phase4b.token_coverage.none).toBe(0)
  })

  it('collects unique models per phase', () => {
    const cases = [
      mkPhaseCase('phase5b', 'pass', { model: 'gpt-4' }),
      mkPhaseCase('phase5b', 'pass', { model: 'claude-3' }),
      mkPhaseCase('phase5b', 'fail', { model: 'gpt-4' }),
    ]
    const agg = aggregateBatchMetrics(cases)
    const models = agg.phase_breakdown.phase5b.models
    expect(models).toContain('gpt-4')
    expect(models).toContain('claude-3')
    expect(new Set(models).size).toBe(models.length) // no duplicates
  })

  it('computes guardrail_pass_rate per phase', () => {
    // Two cases in phase3, each has one guardrail stage:
    //   case 1: guardrail ok=true
    //   case 2: guardrail ok=false
    const cases = [
      mkPhaseCase('phase3', 'pass', {
        totalStages: 1,
        guardrails: [[{ id: 'g1', ok: true }]],
      }),
      mkPhaseCase('phase3', 'fail', {
        totalStages: 1,
        guardrails: [[{ id: 'g1', ok: false }]],
      }),
    ]
    const agg = aggregateBatchMetrics(cases)
    // 1 pass out of 2 total guardrail checks
    expect(agg.phase_breakdown.phase3.guardrail_pass_rate).toBeCloseTo(0.5, 5)
  })

  it('computes validator_pass_rate per validator id within a phase', () => {
    const cases = [
      {
        ...mkPhaseCase('phase6', 'pass'),
        stages: [{
          stageId: 'stage_0',
          round: 1,
          ok: true,
          durationMs: 0,
          retryable: true,
          tokens: { input: 10, output: 5, total: 15 },
          guardrails: [],
          evaluation: {
            validators: [
              { id: 'coverage', ok: true },
              { id: 'structure', ok: false },
            ],
          },
        }],
      },
      {
        ...mkPhaseCase('phase6', 'fail'),
        stages: [{
          stageId: 'stage_0',
          round: 1,
          ok: false,
          durationMs: 0,
          retryable: true,
          tokens: { input: 10, output: 5, total: 15 },
          guardrails: [],
          evaluation: {
            validators: [
              { id: 'coverage', ok: true },
              { id: 'structure', ok: true },
            ],
          },
        }],
      },
    ]

    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase6.validator_pass_rate).toEqual({
      coverage: 1,
      structure: 0.5,
    })
  })

  it('sets guardrail_pass_rate to null when no phase has any guardrails', () => {
    const cases = [mkPhaseCase('phase4a', 'pass', { guardrails: [[]] })]
    const agg = aggregateBatchMetrics(cases)
    expect(agg.phase_breakdown.phase4a.guardrail_pass_rate).toBe(null)
  })

  it('phase_breakdown empty object when no cases have phaseId', () => {
    // Cases without phaseId should not appear in any phase
    const cases = [
      { ...mkPhaseCase('phase3', 'pass'), phaseId: undefined },
    ]
    const agg = aggregateBatchMetrics(cases)
    // All phases have count 0 (no phaseId on the cases)
    for (const phase of CANONICAL_PHASES) {
      expect(agg.phase_breakdown[phase].count).toBe(0)
    }
  })
})
