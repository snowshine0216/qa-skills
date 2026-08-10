import { describe, expect, it } from 'vitest'
import { renderModal } from '../static/renderModal.js'
import { reviewCenter } from '../static/renderReviewCenter.js'

const state = {
  reviewCenter: {
    queue: [{
      artifact_id: 'proposal:<one>', artifact_digest: 'sha256:abc', title: 'Source <proposal>', kind: 'staging-proposal',
      source_path: 'knowledge/staging/source.md', visible_status: 'Needs review', reason: 'Confirm <evidence>',
      evidence: { artifact_path: '/repo/knowledge/staging/source.md', feedback_path: '/state/feedback/events.jsonl' },
      projected_status: 'needs-review', expected_version: 3,
      promotion_eligibility: {
        eligible: false, artifact_id: 'proposal:<one>', digest: 'sha256:abc', version: 3, status: 'needs-review',
      },
      available_actions: ['approve', 'request-changes', 'reject', 'feedback', 'open'], feedback_allowed: true, current: true,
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
  it.each([
    ['queue', 'queue'], ['feedback', 'feedback'], ['decisions', 'decisions'],
  ])('leads %s rows with the filename while retaining escaped identities', (_label, tab) => {
    const fileName = '2dad<script>.json'
    const artifactId = 'proposal:<stable>'
    const sourcePath = 'staging/<exact>.json'
    const row = {
      artifact_id: artifactId, file_name: fileName, title: 'Semantic <title>', source_path: sourcePath,
      visible_status: 'Needs review', kind: 'staging-proposal', current: true,
    }
    const html = reviewCenter({
      ...state,
      reviewCenterView: { ...state.reviewCenterView, tab },
      reviewCenter: { ...state.reviewCenter, [tab]: [row] },
    })

    expect(html).toContain('<strong>2dad&lt;script&gt;.json</strong><code>proposal:&lt;stable&gt;</code>')
    expect(html).toContain('<code>staging/&lt;exact&gt;.json</code>')
    expect(html).not.toContain('<strong>Semantic &lt;title&gt;</strong>')
  })

  it.each([
    ['feedback', 'feedback'], ['decision history', 'decisions'],
  ])('renders escaped semantic title and digest as subordinate %s metadata', (_label, tab) => {
    const html = reviewCenter({
      ...state,
      reviewCenterView: { ...state.reviewCenterView, tab },
      reviewCenter: {
        ...state.reviewCenter,
        [tab]: [{
          artifact_id: 'proposal:<stable>', file_name: '2dad<script>.json', title: 'Semantic <title>',
          artifact_digest: 'sha256:<digest>', source_path: 'staging/<exact>.json',
          visible_status: 'Needs review', kind: 'staging-proposal', current: true,
        }],
      },
    })

    expect(html).toContain('<strong>2dad&lt;script&gt;.json</strong><code>proposal:&lt;stable&gt;</code><small>Semantic &lt;title&gt;</small><code>sha256:&lt;digest&gt;</code>')
    expect(html).toContain('<code>staging/&lt;exact&gt;.json</code>')
  })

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

  it('renders six queue cells with inline content and no Open action', () => {
    const key = 'proposal:<one>\u0000sha256:abc'
    const html = reviewCenter({
      ...state,
      reviewCenter: { ...state.reviewCenter, queue: [{
        ...state.reviewCenter.queue[0],
        available_actions: ['approve', 'request-changes', 'reject'], feedback_allowed: true,
      }] },
      reviewCenterView: {
        ...state.reviewCenterView,
        inlineByKey: {
          [key]: {
            rationale: '',
            preview: {
              phase: 'ready',
              value: {
                artifact_id: 'proposal:<one>', digest: 'sha256:abc', version: 3, review: { status: 'needs-review' },
                rendered_format: 'markdown', rendered_content: '<h2>Safe preview</h2>', rendered_notice: null,
              },
            },
          },
        },
      },
    })

    expect(['File name', 'Status', 'Knowledge content', 'Artifact path', 'Timestamp', 'Action & rationale']
      .every(label => html.includes(`data-label="${label}"`))).toBe(true)
    expect(['File name', 'Status', 'Knowledge content', 'Artifact path', 'Timestamp', 'Action & rationale']
      .every(label => html.includes(`role="group" aria-label="${label}"`) && html.includes(`>${label}</span>`))).toBe(true)
    expect(html).toContain('<h2>Safe preview</h2>')
    expect(html).toContain('class="inline-preview-content markdown-preview"')
    expect(html).toContain('data-action="review-center-expand" data-id="proposal:&lt;one&gt;" data-digest="sha256:abc"')
    expect(html).toContain('data-action="review-center-rationale" data-id="proposal:&lt;one&gt;" data-digest="sha256:abc"')
    expect(html).toContain('data-review-action="approve" data-id="proposal:&lt;one&gt;" data-digest="sha256:abc" data-inline-key="proposal:&lt;one&gt;\u0000sha256:abc" disabled')
    expect(html).not.toContain('data-review-action="feedback"')
    expect(html).not.toContain('data-review-action="open"')
  })

  it('does not manufacture actions when queue eligibility is absent', () => {
    const html = reviewCenter({
      ...state,
      reviewCenter: { ...state.reviewCenter, queue: [{
        ...state.reviewCenter.queue[0], available_actions: undefined, feedback_allowed: undefined,
      }] },
    })

    expect(html).not.toContain('data-review-action=')
  })

  it.each([
    ['matching ready preview', 3, false],
    ['wrong-version ready preview', 4, true],
  ])('uses the exact Queue binding as the action gate for a %s', (_name, version, disabled) => {
    const key = 'proposal:<one>\u0000sha256:abc'
    const html = reviewCenter({
      ...state,
      reviewCenterView: {
        ...state.reviewCenterView,
        inlineByKey: {
          [key]: {
            rationale: 'Verified source.',
            preview: {
              phase: 'ready',
              value: {
                artifact_id: 'proposal:<one>', digest: 'sha256:abc', version,
                review: { status: 'needs-review' }, rendered_format: 'text', content: 'Exact preview',
              },
            },
          },
        },
      },
    })

    const approve = html.match(/<button[^>]+data-review-action="approve"[^>]*>/)?.[0]
    expect(approve).toBeDefined()
    expect(approve?.includes(' disabled')).toBe(disabled)
  })

  it('renders only the three canonical governance paths for an eligible Draft row', () => {
    const html = reviewCenter({ ...state, reviewCenter: { ...state.reviewCenter, queue: [{
      ...state.reviewCenter.queue[0], visible_status: 'Draft',
      projected_status: 'draft',
      promotion_eligibility: {
        eligible: true, artifact_id: 'proposal:<one>', digest: 'sha256:abc', version: 3, status: 'draft',
      },
      available_actions: ['request-changes', 'reject', 'feedback', 'open'], feedback_allowed: true,
    }] } })
    expect(['promote', 'request-changes', 'reject'].every(action => html.includes(`data-review-action="${action}"`))).toBe(true)
    expect(html).not.toContain('data-review-action="feedback"')
    expect(html).not.toContain('data-review-action="open"')
  })

  it.each([
    ['stale Draft', { current: false, eligible: true }],
    ['non-eligible Draft', { current: true, eligible: false }],
  ])('does not resolve Promote for a %s Queue row', (_name, projection) => {
    const html = reviewCenter({ ...state, reviewCenter: { ...state.reviewCenter, queue: [{
      ...state.reviewCenter.queue[0], visible_status: 'Draft', projected_status: 'draft',
      current: projection.current,
      promotion_eligibility: {
        eligible: projection.eligible, artifact_id: 'proposal:<one>', digest: 'sha256:abc', version: 3, status: 'draft',
      },
      available_actions: ['request-changes', 'reject', 'feedback', 'open'],
    }] } })

    expect(html).not.toContain('data-review-action="promote"')
    expect(['request-changes', 'reject'].every(action => html.includes(`data-review-action="${action}"`))).toBe(true)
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

  it('leads review-action dialogs with filenames and wraps semantic metadata below', () => {
    const html = renderModal({ modalStack: [{
      id: 'review-action', action: 'approve',
      artifact: {
        artifact_id: 'proposal:<stable>', file_name: '2dad<script>.json', title: 'Semantic <title>',
        source: 'Repository <source>', source_path: 'staging/<team-a>/2dad<script>.json', path: 'staging/fallback.json',
        digest: 'sha256:<digest>', review: { status: 'needs-review' },
      },
      resulting_status: 'Needs process', comment: 'Ready to submit.', submitting: false,
    }] })

    expect(html).toContain('<h2 id="review-action-heading">2dad&lt;script&gt;.json</h2>')
    expect(html).toContain('Semantic &lt;title&gt;')
    expect(html).toContain('proposal:&lt;stable&gt;')
    expect(html).toContain('Repository &lt;source&gt;')
    expect(html).toContain('staging/&lt;team-a&gt;/2dad&lt;script&gt;.json')
    expect(html).toContain('sha256:&lt;digest&gt;')
    expect(html).toContain('Current: Needs review')
    expect(html).toContain('Result: Needs process')
    expect(html).not.toContain('staging/fallback.json')
    expect(html).not.toContain('<h2 id="review-action-heading">Semantic &lt;title&gt;</h2>')
  })
})
