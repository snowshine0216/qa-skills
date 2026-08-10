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
const queueState = (phase, rationale, overrides = {}) => {
  const row = { ...state.reviewCenter.queue[0], ...(overrides.row ?? {}) }
  const readyValue = {
    artifact_id: row.artifact_id,
    digest: row.artifact_digest,
    version: row.expected_version,
    review: { status: row.projected_status },
    rendered_format: 'text',
    content: 'Exact returned source content',
  }
  const value = phase === 'digest-mismatch' ? { ...readyValue, digest: 'sha256:changed' } : readyValue
  const preview = phase === 'collapsed' ? { phase: 'collapsed' }
    : phase === 'loading' ? { phase: 'loading' }
      : phase === 'error' ? { phase: 'error', error: 'Preview unavailable' }
        : { phase: 'ready', value }
  const key = `${row.artifact_id}\u0000${row.artifact_digest}`
  return {
    ...state,
    reviewCenter: { ...state.reviewCenter, queue: [row] },
    reviewCenterView: {
      ...state.reviewCenterView,
      inlineByKey: { [key]: { preview, rationale, ...(overrides.inline ?? {}) } },
    },
  }
}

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
    expect(html).toContain('data-action="inline-review-action" data-id="proposal:&lt;one&gt;" data-digest="sha256:abc"')
    expect(html).toMatch(/data-review-action="approve"[^>]*data-id="proposal:&lt;one&gt;"[^>]*data-digest="sha256:abc"[^>]* disabled/)
    expect(html).not.toContain('data-inline-key')
    expect(html).not.toContain('data-review-action="feedback"')
    expect(html).not.toContain('data-review-action="open"')
  })

  it('renders both staging proposal previews with their relative paths before actions', () => {
    const html = reviewCenter(queueState('ready', 'Review both exact artifacts.', { inline: {
      preview: {
        phase: 'ready',
        value: {
          artifact_id: 'proposal:<one>', digest: 'sha256:abc', version: 3,
          path: 'staging/source.json', review: { status: 'needs-review' },
          rendered_format: 'text', content: '{"article":{"title":"Candidate"}}',
          bytes: 43, total_bytes: 43, truncated: false,
          promotion_preview: {
            target_path: '/Users/reviewer/repo/knowledge/domain/candidate.md', candidate_content: '# Candidate publication',
            candidate_digest: 'sha256:candidate', body_source: 'body-preview',
            body_source_path: '/Users/reviewer/repo/knowledge/sources/source-body.md', source_artifact_title: 'Source title',
            source_artifact_id: 'source:one', source_snapshot: 'sha256:source',
          },
        },
      },
    } }))

    expect(html).toContain('Candidate publication')
    expect(html).toContain('class="review-center-row review-center-card review-center-row--expanded"')
    expect(html).toContain('class="review-row-preview" role="group" aria-label="Exact review content"')
    expect(html).toContain('knowledge/domain/candidate.md')
    expect(html).toContain('knowledge/sources/source-body.md')
    expect(html).toContain('Bounded source proposal JSON')
    expect(html).toContain('staging/source.json')
    expect(html.indexOf('Candidate publication')).toBeLessThan(html.indexOf('Bounded source proposal JSON'))
    expect(html.indexOf('Bounded source proposal JSON')).toBeLessThan(html.indexOf('Update rationale'))
    expect(html).not.toContain('/Users/reviewer/repo')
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

  it.each(['collapsed', 'loading', 'error', 'digest-mismatch'])('disables Queue actions while preview is %s', phase => {
    const html = reviewCenter(queueState(phase, 'Typed rationale'))

    expect(html.match(/data-review-action="approve"[^>]* disabled/)).toBeTruthy()
  })

  it('enables only projected Queue actions beside an exact matching snapshot', () => {
    const html = reviewCenter(queueState('ready', 'Typed rationale', {
      row: { available_actions: ['approve', 'reject', 'feedback', 'open'] },
    }))

    expect(html).toContain('Exact returned source content')
    expect(html.indexOf('Exact returned source content')).toBeLessThan(html.indexOf('Update rationale'))
    expect(html.indexOf('Update rationale')).toBeLessThan(html.indexOf('data-review-action="approve"'))
    expect(html.match(/data-review-action="approve"[^>]* disabled/)).toBeNull()
    expect(html.match(/data-review-action="reject"[^>]* disabled/)).toBeNull()
    expect(html).not.toContain('data-review-action="request-changes"')
    expect(html).not.toContain('data-review-action="feedback"')
    expect(html).not.toContain('data-review-action="open"')
    expect(html).toContain('data-action="inline-review-action"')
    expect(html).toContain('data-surface="queue"')
    expect(html).toContain('data-status="needs-review"')
    expect(html).toContain('data-version="3"')
    expect(html.match(/role="status"/g)).toHaveLength(1)
  })

  it('locks every Queue action while a submission attempt exists', () => {
    const html = reviewCenter(queueState('ready', 'Typed rationale', { inline: {
      attempt: { action: 'approve' }, message: { text: 'Outcome unknown.', retryable: true },
    } }))

    expect(html.match(/data-review-action="approve"[^>]* disabled/)).toBeTruthy()
    expect(html.match(/data-review-action="reject"[^>]* disabled/)).toBeTruthy()
    expect(html.match(/<textarea[^>]*data-surface="queue"[^>]* disabled/)).toBeTruthy()
    expect(html).toContain('data-action="inline-review-retry"')
    expect(html).toContain('Outcome unknown.')
    expect(html).toContain('Exact returned source content')
    expect(html.indexOf('Exact returned source content')).toBeLessThan(html.indexOf('Typed rationale'))
    expect(html.indexOf('Typed rationale')).toBeLessThan(html.indexOf('Retry submission'))
    expect(html).not.toContain('>Hide knowledge content</button>')
    expect(html).not.toContain('data-inline-key')
    expect(html).not.toContain('\u0000')
  })

  it('keeps a transiently acted row visible with its resulting state under the old status filter', () => {
    const result = queueState('ready', '', {
      row: { visible_status: 'Needs process', projected_status: 'needs-process', available_actions: [] },
      inline: { message: { text: 'Resulting status: Needs process', retryable: false } },
    })
    const html = reviewCenter({
      ...result,
      reviewCenterView: {
        ...result.reviewCenterView,
        filters: { ...result.reviewCenterView.filters, status: 'Needs review' },
        transientVisibleArtifactIds: ['proposal:<one>'],
      },
    })

    expect(html).toContain('Resulting status: Needs process')
    expect(html).toContain('Needs process')
    expect(html).not.toContain('No matching Review Center records.')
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

  it('does not render the removed review-action confirmation modal', () => {
    const html = renderModal({ modalStack: [{
      id: 'review-action', action: 'approve', artifact: { artifact_id: 'proposal:one', digest: 'sha256:one', title: 'Proposal one' },
      resulting_status: 'Needs process', comment: 'Ready to submit.', error: 'Artifact status is stale', submitting: true,
    }] })

    expect(html).toBe('')
  })

  it('continues to render unrelated artifact and help dialogs', () => {
    const artifactHtml = renderModal({ modalStack: [{
      id: 'artifact', tab: 'lineage', artifact: {
        artifact_id: 'article:one', digest: 'sha256:one', title: 'Article one', source: 'Repository',
        status: 'processed', category: 'domain', path: 'knowledge/domain/one.md', references: [],
      },
    }] })
    const helpHtml = renderModal({
      summary: { roots: { knowledge_root: 'knowledge/' } },
      modalStack: [{ id: 'help' }],
    })

    expect(artifactHtml).toContain('Article one')
    expect(artifactHtml).toContain('data-tab="lineage"')
    expect(helpHtml).toContain('How Knowledge Ops works')
    expect(helpHtml).toContain('data-action="close-modal"')
  })
})
