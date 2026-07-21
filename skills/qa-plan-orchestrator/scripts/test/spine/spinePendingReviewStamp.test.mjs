import { describe, it, expect } from 'vitest'
import { stampPendingReviewIfPresent } from '../../lib/spine/spinePendingReviewStamp.mjs'

// Focused pin of the physical-home import surface (finalizeSpineContract.test.mjs
// already exercises the full Item 5.5 stamping behavior end-to-end).
describe('stampPendingReviewIfPresent (leaf module)', () => {
  it('clears a stale top-level marker when pendingReview is absent', () => {
    const spine = { capability_draft_pending_review: { slug: 'x', path: 'p' }, dimensions: [] }
    const out = stampPendingReviewIfPresent({ spine, decisionContext: {}, consumed: [] })
    expect(out).not.toHaveProperty('capability_draft_pending_review')
  })

  it('is a no-op when pendingReview is absent and there is no stale marker', () => {
    const spine = { dimensions: [] }
    expect(stampPendingReviewIfPresent({ spine, decisionContext: {}, consumed: [] })).toBe(spine)
  })

  it('stamps the top-level marker and every consumed dimension/platform row when pendingReview is present', () => {
    const spine = {
      dimensions: [{ id: 'metric-data-type', values: ['Integer'] }, { id: 'other', values: ['x'] }],
      platform_matrix: [{ token: 'Library-Report' }],
      source_accounting: [{ source: 'capability_matrix', outcome: 'used' }, { source: 'taxonomy_backstop', outcome: 'used' }],
    }
    const decisionContext = { pendingReview: { slug: 'advanced-sort', path: 'knowledge/domain/advanced-sort.md' } }
    const consumed = [{ dimensionId: 'metric-data-type' }]

    const out = stampPendingReviewIfPresent({ spine, decisionContext, consumed })

    expect(out.capability_draft_pending_review).toEqual({ slug: 'advanced-sort', path: 'knowledge/domain/advanced-sort.md' })
    expect(out.dimensions.find((d) => d.id === 'metric-data-type').evidence_status).toBe('draft-pending-review')
    expect(out.dimensions.find((d) => d.id === 'other').evidence_status).toBeUndefined()
    expect(out.source_accounting.find((e) => e.source === 'capability_matrix').evidence_status).toBe('draft-pending-review')
    expect(out.source_accounting.find((e) => e.source === 'taxonomy_backstop').evidence_status).toBeUndefined()
  })
})
