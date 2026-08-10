import { describe, expect, it } from 'vitest'
import { renderArtifactDetail } from '../static/renderArtifactDetail.js'

const modal = {
  tab: 'content', reviewMode: 'default', reviewReason: '', reviewError: '',
  artifact: {
    artifact_id: 'proposal:one', digest: 'sha256:one', title: 'One proposal', source: 'Repository',
    status: 'needs-review', path: 'knowledge/staging/one.md', preview_kind: 'text', content: '# Raw source',
    rendered_format: 'markdown', rendered_content: '<h1>Exact rendered source</h1>', rendered_notice: null,
    review: {
      status: 'needs-review', projected_status: 'needs-review', expected_version: 3, current: true,
      governable: true, available_actions: ['approve', 'request-changes', 'reject', 'feedback', 'open'],
      promotion_eligibility: {
        eligible: false, artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'needs-review',
      },
    },
    version: 3,
    feedback_allowed: true,
  },
}

describe('artifact detail rendering', () => {
  it('removes the review tab and places controls under exact content', () => {
    const html = renderArtifactDetail(modal)

    expect(html).not.toContain('Review &amp; feedback')
    expect(html).toContain('data-tab="content"')
    expect(html).toContain('data-tab="lineage"')
    expect(html).not.toContain('data-tab="review"')
    expect(html).toContain('<h1>Exact rendered source</h1>')
    expect(html.indexOf('Exact source content')).toBeLessThan(html.indexOf('Governance review'))
    expect(html).not.toContain('Record feedback')
    expect(html).not.toContain('data-review-action="feedback"')
    expect(html).not.toContain('data-review-action="open"')
    expect(['approve', 'request-changes', 'reject'].every(action => html.includes(`data-review-action="${action}"`))).toBe(true)
  })

  it.each([
    ['stale Draft', { current: false, eligible: true }],
    ['non-eligible Draft', { current: true, eligible: false }],
  ])('does not resolve Promote for a %s', (_name, projection) => {
    const html = renderArtifactDetail({
      ...modal,
      artifact: {
        ...modal.artifact, status: 'draft',
        review: {
          ...modal.artifact.review, status: 'draft', projected_status: 'draft', current: projection.current,
          available_actions: ['request-changes', 'reject', 'feedback', 'open'],
          promotion_eligibility: {
            eligible: projection.eligible, artifact_id: 'proposal:one', digest: 'sha256:one', version: 3, status: 'draft',
          },
        },
      },
    })

    expect(html).not.toContain('data-review-action="promote"')
    expect(['request-changes', 'reject'].every(action => html.includes(`data-review-action="${action}"`))).toBe(true)
  })
})
