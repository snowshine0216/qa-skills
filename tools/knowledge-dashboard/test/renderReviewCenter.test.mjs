import { describe, expect, it } from 'vitest'
import { renderModal } from '../static/renderModal.js'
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
const rejectedDialogs = Object.freeze([
  ['promote', 'Published', 'Promotion status is stale'], ['approve', 'Needs process', 'Artifact status is stale'],
  ['request-changes', 'Changes requested', 'Review state changed'], ['reject', 'Rejected', 'Artifact digest is stale'],
  ['feedback', 'Status unchanged', 'Artifact digest is stale'],
])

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

  it('renders all four governance paths for a Draft row', () => {
    const html = reviewCenter({ ...state, reviewCenter: { ...state.reviewCenter, queue: [{ ...state.reviewCenter.queue[0], visible_status: 'Draft' }] } })
    expect(['promote', 'request-changes', 'reject', 'feedback'].every(action => html.includes(`data-review-action="${action}"`))).toBe(true)
  })

  it('renders Feedback with its immutable submission status', () => {
    const html = reviewCenter({
      ...state,
      reviewCenterView: { ...state.reviewCenterView, tab: 'feedback', filters: { status: 'Needs process', kind: 'all', current: 'all' } },
      reviewCenter: { ...state.reviewCenter, feedback: [{
        ...state.reviewCenter.feedback[0], visible_status: 'Needs process', submission_status: 'Needs process',
      }] },
    })

    expect(html).toContain('Needs process')
    expect(html).not.toContain('No matching Review Center records.')
  })

  it('compacts absolute evidence paths while retaining the authoritative location', () => {
    const html = reviewCenter({
      ...state,
      reviewCenter: { ...state.reviewCenter, queue: [{ ...state.reviewCenter.queue[0], evidence: {
        artifact_path: '/private/var/folders/fixture/knowledge/staging/source.md',
      } }] },
    })

    expect(html).toContain('title="/private/var/folders/fixture/knowledge/staging/source.md"')
    expect(html).toContain('knowledge/staging/source.md</code>')
    expect(html).not.toContain('> /private/var/folders/fixture/knowledge/staging/source.md</code>')
  })

  it('uses one action status region and locks every action control while submitting', () => {
    const html = renderModal({ modalStack: [{
      id: 'review-action', action: 'approve', artifact: { artifact_id: 'proposal:one', digest: 'sha256:one', title: 'Proposal one' },
      resulting_status: 'Needs process', comment: 'Ready to submit.', error: 'Artifact status is stale', submitting: true,
    }] })

    expect(html.match(/role="status"/g)).toHaveLength(1)
    expect(html).not.toContain('role="alert"')
    expect(html).toContain('Artifact status is stale')
    expect(html).toContain('id="review-action-comment" aria-invalid="true" aria-describedby="review-action-message" disabled')
    expect(html).toContain('data-action="close-review-action" aria-label="Close confirmation" disabled')
    expect(html).toContain('data-action="close-review-action" disabled')
    expect(html).toContain('data-action="confirm-review-action" disabled')
  })

  it.each(rejectedDialogs)('renders the retained %s error through one owned status region', (action, resultingStatus, error) => {
    const html = renderModal({ modalStack: [{
      id: 'review-action', action, artifact: { artifact_id: 'proposal:one', digest: 'sha256:one', title: 'Proposal one' },
      resulting_status: resultingStatus, comment: 'Evidence remains valid after recheck.', error, submitting: false,
    }] })

    expect(html.match(/role="status"/g)).toHaveLength(1)
    expect(html).not.toContain('role="alert"')
    expect(html).toContain(`CONFIRM ${action}`)
    expect(html).toContain(`Result: ${resultingStatus}`)
    expect(html).toContain('Evidence remains valid after recheck.')
    expect(html).toContain(error)
  })
})
