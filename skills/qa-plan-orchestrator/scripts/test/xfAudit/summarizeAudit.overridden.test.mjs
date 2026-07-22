// skills/qa-plan-orchestrator/scripts/test/summarizeAudit.overridden.test.mjs
import { describe, it, expect } from 'vitest'
import { summarizeAudit } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const audit = (overrides = {}) => ({
  schema_version: 1,
  reservoir_size: 4,
  verdicts: [
    { pattern_id: 'a', verdict: 'APPLIED', target_category: 'Functional', scenarios: [{ title: 't1' }] },
    { pattern_id: 'b', verdict: 'ALREADY_COVERED', target_category: 'Functional' },
    { pattern_id: 'c', verdict: 'SKIPPED', target_category: 'Functional', reason: 'out-of-scope per draft' },
    { pattern_id: 'd', verdict: 'OVERRIDDEN_BY_REVIEW', target_category: 'Functional', reason: 'rn', scenarios: [] },
  ],
  ...overrides,
})

describe('summarizeAudit overriddenByReview option (AC-SUMMARY-1, AC-T-9)', () => {
  it('defaults overridden_by_review to 0 when option omitted', () => {
    const s = summarizeAudit(audit())
    expect(s.overridden_by_review).toBe(0)
  })

  it('reflects options.overriddenByReview when supplied', () => {
    const s = summarizeAudit(audit(), { overriddenByReview: 1 })
    expect(s.overridden_by_review).toBe(1)
  })

  it('Number-coerces non-numeric input (defensive)', () => {
    const s = summarizeAudit(audit(), { overriddenByReview: '3' })
    expect(s.overridden_by_review).toBe(3)
  })

  it('preserves wallClockMs + driftCount alongside overriddenByReview', () => {
    const s = summarizeAudit(audit(), { wallClockMs: 1500, driftCount: 2, overriddenByReview: 1 })
    expect(s.wall_clock_ms).toBe(1500)
    expect(s.verdict_drift_count).toBe(2)
    expect(s.overridden_by_review).toBe(1)
  })

  it('AC-SUMMARY-4: applied + already_covered + overridden + skipped sums to reservoir_size after reconciliation', () => {
    const s = summarizeAudit(audit(), { overriddenByReview: 1 })
    expect(s.applied + s.already_covered + s.overridden_by_review + s.skipped).toBe(s.reservoir_size)
  })
})
