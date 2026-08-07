import { describe, expect, it } from 'vitest'
import { reviewCenter } from '../static/renderReviewCenter.js'

const state = {
  reviewCenter: {
    queue: [{
      artifact_id: 'proposal:<one>', artifact_digest: 'sha256:abc', title: 'Source <proposal>', kind: 'staging-proposal',
      source_path: 'knowledge/staging/source.md', visible_status: 'Needs review', reason: 'Confirm <evidence>',
      evidence: { artifact_path: '/repo/knowledge/staging/source.md', feedback_path: '/state/feedback/events.jsonl' }, current: true,
    }],
    feedback: [{ event_id: 'feedback-1', artifact_id: 'proposal:<one>', title: 'Source <proposal>', visible_status: 'Needs review', comment: 'Add <source>', source_path: 'knowledge/staging/source.md', current: true }],
    decisions: [{ event_id: 'decision-1', artifact_id: 'proposal:<one>', title: 'Source <proposal>', visible_status: 'Changes requested', reason: 'Clarify <scope>', source_path: 'knowledge/staging/source.md', current: true }],
    counts: { 'Needs review': 1 }, attention_count: 1,
  },
  reviewCenterView: { tab: 'queue', filters: { status: 'all', kind: 'all', current: 'all' } },
}

describe('Review Center rendering', () => {
  it('renders Queue navigation, escaped queue context, filters, and mobile cards', () => {
    const html = reviewCenter(state)

    expect(html).toContain('Review Center')
    expect(html).toContain('role="tablist"')
    expect(html).toContain('data-action="review-center-tab"')
    expect(html).toContain('data-action="review-center-filter"')
    expect(html).toContain('Needs review')
    expect(html).toContain('Confirm &lt;evidence&gt;')
    expect(html).toContain('knowledge/staging/source.md')
    expect(html).toContain('review-center-card')
    expect(html).toContain('id="review-action-approve-70-72-6f-70-6f-73-61-6c-3a-3c-6f-6e-65-3e"')
    expect(html).not.toContain('Source <proposal>')
  })
})
