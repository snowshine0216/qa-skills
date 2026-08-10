import { describe, expect, it } from 'vitest'
import { renderArtifactDetail } from '../static/renderArtifactDetail.js'

const modal = {
  tab: 'content', reviewMode: 'default', reviewReason: '', reviewError: '',
  artifact: {
    artifact_id: 'proposal:one', digest: 'sha256:one', title: 'One proposal', source: 'Repository',
    status: 'needs-review', path: 'knowledge/staging/one.md', preview_kind: 'text', content: '# Raw source',
    rendered_format: 'markdown', rendered_content: '<h1>Exact rendered source</h1>', rendered_notice: null,
    review: { status: 'needs-review', governable: true, available_actions: ['approve', 'request-changes', 'reject'] },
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
    expect(html.indexOf('Exact source content')).toBeLessThan(html.indexOf('Record feedback'))
  })
})
