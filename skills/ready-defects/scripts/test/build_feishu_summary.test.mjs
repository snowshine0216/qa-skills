import { describe, it, expect } from 'vitest'
import { computeRiskCounts, topRisk, buildTextSummary } from '../lib/build_feishu_summary.mjs'

describe('computeRiskCounts', () => {
  it('counts defects by risk level', () => {
    const defects = {
      'A-1': { analysis_status: 'completed', risk_level: 'high' },
      'A-2': { analysis_status: 'completed', risk_level: 'critical' },
      'A-3': { analysis_status: 'completed', risk_level: 'high' },
      'A-4': { analysis_status: 'completed', risk_level: 'medium' },
    }
    const counts = computeRiskCounts(defects)
    expect(counts.critical).toBe(1)
    expect(counts.high).toBe(2)
    expect(counts.medium).toBe(1)
    expect(counts.low).toBe(0)
  })

  it('handles unknown/null risk levels', () => {
    const defects = {
      'A-1': { analysis_status: 'completed', risk_level: null },
      'A-2': { analysis_status: 'completed', risk_level: undefined },
    }
    const counts = computeRiskCounts(defects)
    expect(counts.unknown).toBe(2)
  })

  it('returns all-zero counts for empty defects', () => {
    const counts = computeRiskCounts({})
    expect(counts.critical).toBe(0)
    expect(counts.high).toBe(0)
    expect(counts.medium).toBe(0)
    expect(counts.low).toBe(0)
  })
})

describe('topRisk', () => {
  it('returns "critical" when any critical defects present', () => {
    expect(topRisk({ critical: 1, high: 5, medium: 2, low: 0, unknown: 0 })).toBe('critical')
  })

  it('returns "high" when no critical but high present', () => {
    expect(topRisk({ critical: 0, high: 3, medium: 1, low: 0, unknown: 0 })).toBe('high')
  })

  it('returns "unknown" when all counts are zero', () => {
    expect(topRisk({ critical: 0, high: 0, medium: 0, low: 0, unknown: 0 })).toBe('unknown')
  })

  it('returns "low" when only low risk defects present', () => {
    expect(topRisk({ critical: 0, high: 0, medium: 0, low: 2, unknown: 0 })).toBe('low')
  })
})

describe('buildTextSummary', () => {
  const makeTask = (overrides = {}) => ({
    run_key: 'ready-defects-2026-03-30',
    total_defects: 3,
    completed_defects: 2,
    failed_defects: ['A-3'],
    jql: 'type = Defect AND ...',
    defects: {
      'A-1': { analysis_status: 'completed', risk_level: 'high' },
      'A-2': { analysis_status: 'completed', risk_level: 'medium' },
      'A-3': { analysis_status: 'failed', risk_level: null },
    },
    ...overrides,
  })

  it('includes the run key in output', () => {
    const text = buildTextSummary(makeTask())
    expect(text).toContain('ready-defects-2026-03-30')
  })

  it('includes defect counts', () => {
    const text = buildTextSummary(makeTask())
    expect(text).toContain('2 analyzed')
    expect(text).toContain('3 total')
  })

  it('includes risk distribution', () => {
    const text = buildTextSummary(makeTask())
    expect(text).toContain('1 HIGH')
    expect(text).toContain('1 MEDIUM')
  })

  it('shows top risk as HIGH when 1 high and 1 medium', () => {
    const text = buildTextSummary(makeTask())
    expect(text).toContain('HIGH')
  })

  it('handles zero defects gracefully', () => {
    const text = buildTextSummary(makeTask({ total_defects: 0, completed_defects: 0, failed_defects: [], defects: {} }))
    expect(text).toContain('ready-defects-2026-03-30')
    expect(text).toContain('0 total')
  })
})
