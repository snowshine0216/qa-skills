import { describe, it, expect } from 'vitest'
import { projectPromotionSummary } from '../../lib/pipeline/knowledgePromotionSummary.mjs'

const REPORT = {
  promoted_count: 1,
  latest_sync_promoted_count: 1,
  skipped_count: 2,
  skipped_by_reason: { not_non_obvious: ['f-1', 'f-2'] },
  force_promoted: [],
}

describe('projectPromotionSummary', () => {
  it('projects cumulative from findings.jsonl separately from latest-sync', () => {
    const findings = Array.from({ length: 82 }, (_, i) => ({
      finding_id: `f-${i + 1}`,
      promoted_at: 't',
    }))
    const summary = projectPromotionSummary(REPORT, findings)
    expect(summary.latest_sync_promoted_count).toBe(1)
    expect(summary.promoted_count).toBe(1)
    expect(summary.cumulative_promoted_count).toBe(82)
    expect(summary.latest_sync_promoted_count).not.toBe(summary.cumulative_promoted_count)
  })

  it('does not relabel already-promoted findings as skipped novelty failures', () => {
    const summary = projectPromotionSummary(REPORT, [
      { finding_id: 'f-1', promoted_at: 't' },
      { finding_id: 'f-2' },
    ])
    expect(summary.skipped_by_reason).toEqual({ not_non_obvious: ['f-2'] })
    expect(summary.skipped_count).toBe(1)
    expect(summary.already_promoted).toEqual(['f-1'])
  })
})
