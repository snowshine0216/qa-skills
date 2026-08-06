import { describe, expect, it } from 'vitest'
import {
  cacheDiagnosticsFromUsage,
  compareExperiment,
  tokensTotalFromUsage,
  verifyExitGates,
} from '../lib/comparison.mjs'

function execution(partial) {
  return {
    execution_id: partial.execution_id,
    fixture_id: partial.fixture_id || 'fix-a',
    repetition: partial.repetition || 1,
    arm: partial.arm,
    tokens_total: partial.tokens_total,
    wall_time_ms: partial.wall_time_ms,
    token_measurement_complete: partial.token_measurement_complete !== false,
    cache: partial.cache || { cache_read: 0, cache_creation: 0 },
    halt_reason: partial.halt_reason || null,
    quality: partial.quality || {
      deterministic_ok: true,
      grader: { actionability: 5, citation: 5 },
    },
    invalid: partial.invalid || false,
    invalid_reason: partial.invalid_reason,
  }
}

describe('token metric helpers', () => {
  it('uses input+output only and keeps cache diagnostic', () => {
    expect(tokensTotalFromUsage({ input: 100, output: 40, cache_read: 9, cache_creation: 3 })).toBe(140)
    expect(cacheDiagnosticsFromUsage({ input: 100, output: 40, cache_read: 9, cache_creation: 3 }))
      .toEqual({ cache_read: 9, cache_creation: 3 })
    expect(() => tokensTotalFromUsage({ input: 1 })).toThrow(/TOKEN_MEASUREMENT_INCOMPLETE/)
  })
})

describe('compareExperiment / verifyExitGates', () => {
  it('passes when four treatment executions meet aggregate and per-pair gates', () => {
    const executions = []
    for (const fixture of ['fix-a', 'fix-b']) {
      for (const repetition of [1, 2]) {
        executions.push(execution({
          execution_id: `${fixture}-r${repetition}-control`,
          fixture_id: fixture,
          repetition,
          arm: 'control',
          tokens_total: 1000,
          wall_time_ms: 10000,
        }))
        executions.push(execution({
          execution_id: `${fixture}-r${repetition}-treatment`,
          fixture_id: fixture,
          repetition,
          arm: 'treatment',
          tokens_total: 700,
          wall_time_ms: 7000,
        }))
      }
    }
    const report = compareExperiment(executions)
    expect(report.aggregates.token_ratio).toBe(0.7)
    expect(report.aggregates.time_ratio).toBe(0.7)
    expect(report.pairs).toHaveLength(4)
    expect(verifyExitGates(report)).toEqual({ ok: true, failures: [] })
  })

  it('uses exact unrounded ratios and rejects pair > 1.05 even when aggregate passes', () => {
    const executions = [
      execution({ execution_id: 'c1', arm: 'control', tokens_total: 1000, wall_time_ms: 1000 }),
      execution({ execution_id: 't1', arm: 'treatment', tokens_total: 1060, wall_time_ms: 700 }),
      execution({
        execution_id: 'c2', fixture_id: 'fix-b', arm: 'control', tokens_total: 1000, wall_time_ms: 1000,
      }),
      execution({
        execution_id: 't2', fixture_id: 'fix-b', arm: 'treatment', tokens_total: 100, wall_time_ms: 100,
      }),
    ]
    const report = compareExperiment(executions)
    expect(report.pairs.find((p) => p.fixture_id === 'fix-a').token_ratio).toBe(1.06)
    const verified = verifyExitGates(report)
    expect(verified.ok).toBe(false)
    expect(verified.failures.some((f) => f.includes('fix-a'))).toBe(true)
  })

  it('excludes invalidated pairs and fails incomplete measurements', () => {
    const report = compareExperiment([
      execution({ execution_id: 'bad', arm: 'control', tokens_total: 1, wall_time_ms: 1, invalid: true, invalid_reason: 'digest mismatch' }),
      execution({ execution_id: 'incomplete', arm: 'treatment', tokens_total: 1, wall_time_ms: 1, token_measurement_complete: false }),
    ])
    expect(report.invalidations).toHaveLength(2)
    expect(verifyExitGates(report).ok).toBe(false)
  })

  it('fails independent treatment quality / validation-failed gates', () => {
    const report = compareExperiment([
      execution({
        execution_id: 'c', arm: 'control', tokens_total: 100, wall_time_ms: 100,
        quality: { deterministic_ok: true, grader: { actionability: 5, citation: 5 } },
      }),
      execution({
        execution_id: 't', arm: 'treatment', tokens_total: 50, wall_time_ms: 50,
        halt_reason: 'validation-failed',
        quality: { deterministic_ok: false, grader: { actionability: 3, citation: 5 } },
      }),
    ])
    const verified = verifyExitGates(report)
    expect(verified.ok).toBe(false)
    expect(verified.failures.some((f) => /validation-failed/.test(f))).toBe(true)
    expect(verified.failures.some((f) => /actionability/.test(f))).toBe(true)
  })
})
