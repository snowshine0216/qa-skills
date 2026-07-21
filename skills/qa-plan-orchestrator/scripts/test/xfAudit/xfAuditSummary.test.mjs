import { describe, it, expect } from 'vitest'
import { summarizeAudit } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const AUDIT = {
  feature_key: 'BCDA-9155',
  reservoir_size: 5,
  verdicts: [
    { verdict: 'APPLIED', target_category: 'Regression / Known Risks', scenarios: [{}, {}], cross_cut_attachments: null },
    { verdict: 'APPLIED', target_category: 'cross-cut AC', scenarios: [], cross_cut_attachments: [{}, {}, {}] },
    { verdict: 'ALREADY_COVERED', target_category: 'Compatibility', scenarios: [], cross_cut_attachments: null },
    { verdict: 'SKIPPED', target_category: 'Security', scenarios: [], cross_cut_attachments: null },
    { verdict: 'SKIPPED', target_category: 'i18n', scenarios: [], cross_cut_attachments: null },
  ],
}

describe('summarizeAudit — AC-TEL-1, AC-TEL-3', () => {
  it('counters derived from verdicts', () => {
    const s = summarizeAudit(AUDIT, { wallClockMs: 1234, driftCount: 0 })
    expect(s.schema_version).toBe(1)
    expect(s.reservoir_size).toBe(5)
    expect(s.applied).toBe(2)
    expect(s.already_covered).toBe(1)
    expect(s.skipped).toBe(2)
    expect(s.overridden_by_review).toBe(0) // item 005 fills this
    expect(s.scenarios_injected).toBe(2)   // sum across APPLIED non-cross-cut
    expect(s.cross_cut_bullets_attached).toBe(3)
    expect(s.wall_clock_ms).toBe(1234)
    expect(s.verdict_drift_count).toBe(0)
  })
})
