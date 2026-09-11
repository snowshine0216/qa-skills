import { describe, it, expect } from 'vitest'
import { formatKnowledgePromotionLine } from '../../lib/run-reporting/knowledgePromotionLine.mjs'

describe('formatKnowledgePromotionLine', () => {
  it('labels cumulative separately from latest-sync', () => {
    const text = formatKnowledgePromotionLine({
      promoted_count: 1,
      latest_sync_promoted_count: 1,
      cumulative_promoted_count: 82,
      skipped_count: 0,
      skipped_by_reason: {},
      already_promoted: ['f-1'],
    })
    expect(text).toContain('- Knowledge promotions (cumulative, distinct finding_ids): 82')
    expect(text).toContain('- Knowledge promotions this latest sync (not the run total): 1')
    expect(text).toContain('- Knowledge already promoted (not a novelty skip): 1')
    expect(text).not.toContain('Knowledge save skipped')
  })

  it('keeps the skipped-findings line with reasons', () => {
    const text = formatKnowledgePromotionLine({
      promoted_count: 3,
      skipped_count: 2,
      skipped_by_reason: { not_non_obvious: ['f-4'], not_durable: ['f-5'] },
    })
    expect(text).toContain('- Knowledge save skipped 2 findings (not_durable: 1; not_non_obvious: 1).')
    expect(text).toContain('- Knowledge promotions this latest sync (not the run total): 3')
  })
})
