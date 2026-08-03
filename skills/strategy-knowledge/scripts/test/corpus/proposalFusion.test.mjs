import { describe, expect, it } from 'vitest'
import { buildProposal } from '../../lib/corpus/proposalBuilder.mjs'
import { compareProposal } from '../../lib/corpus/deduplicate.mjs'

const input = {
  source: { artifact_id: 'source:page:1@v2', page_id: '1', version: 2, title: 'BCIN-1 Snapshot', body_path: 'sources/page.md', body_sha256: 'abc' },
  snapshotId: 'sha256:snapshot',
  classification: { class: 'feature-qa-summary', evidence: ['heading:qa-summary'] },
  facets: { execution_planes: ['server'], client_surfaces: ['library-web'], backend_components: [], product_objects: ['subscription'], quality_dimensions: ['functional'], source_artifact_kinds: ['confluence-page', 'qa-summary'] },
  body: '# QA Summary\nSnapshot subscription expected behavior.',
  availableAt: '2026-08-03T00:00:00Z',
  facetEvidence: [{ field: 'execution_planes', value: 'server', start: 13, end: 19, text: 'server' }],
  unmappedMentions: ['Mystery Service'],
}

describe('proposal identity and fusion disposition', () => {
  it('builds stable IDs and semantic digests independent of object key order', () => {
    const first = buildProposal(input)
    const second = buildProposal({ ...input, facets: { ...input.facets } })
    expect(first.proposal_id).toBe(second.proposal_id)
    expect(first.semantic_digest).toMatch(/^sha256:[a-f0-9]{64}$/)
    expect(first.article.status).toBe('staging')
    expect(first.facet_evidence).toEqual(input.facetEvidence)
    expect(first.unmapped_mentions).toEqual(['Mystery Service'])
  })

  it.each([
    ['duplicate', { source_artifacts: ['source:page:1@v2'], semantic_digest: null }],
    ['supersede', { source_artifacts: ['source:page:1@v2'], semantic_digest: 'sha256:different' }],
    ['conflict', { title: 'BCIN-1 Snapshot', facets: input.facets, semantic_digest: 'sha256:different' }],
  ])('marks %s without silently publishing', (kind, entryPatch) => {
    const proposal = buildProposal(input)
    const entry = { title: 'Other', search_text: 'unrelated', ...entryPatch }
    if (kind === 'duplicate') entry.semantic_digest = proposal.semantic_digest
    expect(compareProposal(proposal, [entry]).kind).toBe(kind)
  })

  it('marks a novel proposal new and an unfaceted proposal needs-review', () => {
    const proposal = buildProposal(input)
    expect(compareProposal(proposal, [])).toMatchObject({ kind: 'new' })
    expect(compareProposal({ ...proposal, article: { ...proposal.article, facets: {} } }, [])).toMatchObject({ kind: 'needs-review' })
  })

  it('marks a semantically similar live article for reviewer-controlled merge', () => {
    const proposal = buildProposal(input)
    expect(compareProposal(proposal, [{
      title: 'Existing',
      search_text: proposal.article.body_preview,
      facets: { product_objects: ['other'] },
    }])).toMatchObject({ kind: 'merge' })
  })
})
