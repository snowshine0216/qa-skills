import { describe, expect, it } from 'vitest'
import { actionsForReviewRow, contentMarkup, reviewRowKey } from '../static/reviewCenterPresentation.js'

describe('Review Center presentation helpers', () => {
  it('preserves promote and retract without guessing from labels', () => {
    expect(actionsForReviewRow({
      visible_status: 'Draft',
      available_actions: ['request-changes', 'reject'],
      feedback_allowed: true,
    })).toEqual(['promote', 'request-changes', 'reject', 'feedback'])
    expect(actionsForReviewRow({
      visible_status: 'Changes requested',
      available_actions: ['approve', 'retract-change-request', 'reject'],
      feedback_allowed: true,
    })).toEqual(['approve', 'retract-change-request', 'reject', 'feedback'])
  })

  it('does not allow special actions to bypass their eligibility gates', () => {
    expect(actionsForReviewRow({
      visible_status: 'Needs review',
      available_actions: ['promote'],
      feedback_allowed: true,
    })).toEqual(['feedback'])
    expect(actionsForReviewRow({
      visible_status: 'Needs review',
      available_actions: ['feedback'],
      feedback_allowed: false,
    })).toEqual([])
  })

  it('keys scoped row state by artifact identity and immutable digest', () => {
    expect(reviewRowKey({ artifact_id: 'proposal:one', artifact_digest: 'sha256:one' }))
      .toBe('proposal:one\u0000sha256:one')
  })

  it('trusts only server-rendered Markdown and escapes text fallbacks', () => {
    expect(contentMarkup({
      rendered_format: 'markdown',
      rendered_content: '<h2>Rendered safely by the server</h2>',
      content: '<script>ignored()</script>',
    })).toBe('<h2>Rendered safely by the server</h2>')
    expect(contentMarkup({
      rendered_format: 'text',
      content: '<script>alert(1)</script>',
      rendered_notice: 'Text preview is truncated.',
    })).toBe('<p class="content-notice">Text preview is truncated.</p><pre>&lt;script&gt;alert(1)&lt;/script&gt;</pre>')
  })
})
