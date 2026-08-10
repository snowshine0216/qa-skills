import { describe, expect, it } from 'vitest'
import {
  artifactActionInput,
  contentMarkup,
  isReadyPreviewBinding,
  resolveGovernanceActions,
  reviewRowActionInput,
  reviewRowKey,
} from '../static/reviewCenterPresentation.js'

describe('Review Center presentation helpers', () => {
  it.each([
    ['draft', true, true, ['request-changes', 'reject'], ['promote', 'request-changes', 'reject']],
    ['needs-review', false, true, ['approve', 'request-changes', 'reject'], ['approve', 'request-changes', 'reject']],
    ['changes-requested', false, true, ['approve', 'retract-change-request', 'reject'], ['approve', 'retract-change-request', 'reject']],
    ['draft', true, false, ['request-changes', 'reject'], ['request-changes', 'reject']],
    ['needs-process', false, true, [], []],
  ])('resolves %s from canonical projection only', (projected_status, eligible, current, available_actions, expected) => {
    const promotion_eligibility = { eligible, artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'draft' }
    expect(resolveGovernanceActions({
      artifact_id: 'proposal:one', artifact_digest: 'sha256:one', projected_status,
      expected_version: 3, current, promotion_eligibility,
      available_actions: [...available_actions, 'feedback', 'open'],
    })).toEqual(expected)
  })

  it('adapts Inventory and Queue projections without inferring display state', () => {
    const promotion_eligibility = Object.freeze({
      eligible: true, artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'draft',
    })
    const expected = {
      artifact_id: 'proposal:one', artifact_digest: 'sha256:one', projected_status: 'draft',
      expected_version: 3, current: true, promotion_eligibility,
      available_actions: ['request-changes', 'reject', 'feedback', 'open'],
    }
    expect(artifactActionInput({
      artifact_id: 'proposal:one', digest: 'sha256:one', visible_status: 'Rejected',
      review: {
        projected_status: 'draft', expected_version: 3, current: true,
        promotion_eligibility, available_actions: expected.available_actions,
      },
    })).toEqual(expected)
    expect(reviewRowActionInput({ ...expected, visible_status: 'Published' })).toEqual(expected)
  })

  it.each([
    ['collapsed', { phase: 'collapsed' }, false],
    ['loading', { phase: 'loading' }, false],
    ['wrong digest', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:two', review: { status: 'needs-review' }, version: 3 } }, false],
    ['wrong projected status', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:one', review: { status: 'changes-requested' }, version: 3 } }, false],
    ['wrong version', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:one', review: { status: 'needs-review' }, version: 4 } }, false],
    ['exact snapshot', { phase: 'ready', value: { artifact_id: 'proposal:one', digest: 'sha256:one', review: { status: 'needs-review' }, version: 3 } }, true],
  ])('accepts Queue action readiness only for %s', (_case, preview, expected) => {
    expect(isReadyPreviewBinding({
      queue: {
        artifact_id: 'proposal:one', artifact_digest: 'sha256:one', projected_status: 'needs-review',
        expected_version: 3, current: true,
      },
      preview,
    })).toBe(expected)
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
