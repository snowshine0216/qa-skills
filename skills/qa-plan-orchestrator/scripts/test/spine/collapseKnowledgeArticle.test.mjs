import { describe, expect, it } from 'vitest'
import { buildCollapseKnowledgeArticle, collapseArticleSlug } from '../../lib/spine/collapseKnowledgeArticle.mjs'
import { collectCollapseProposals } from '../../lib/spine/collapseProposals.mjs'

const PARITY_SPINE = {
  dimensions: [{
    id: 'subscription-localization-strings',
    values: [
      { value: "Library type-dropdown 'Snapshot' (msg 5543)", role: 'representative', class_id: 'localization-string' },
      {
        value: "Workstation type-column 'Snapshot' (msg 1193)", role: 'collapsed',
        collapsed_into: "Library type-dropdown 'Snapshot' (msg 5543)", covered_by_class: 'localization-string',
        equivalence_status: 'verified', evidence_ids: ['PR-16260'], reason: 'same Snapshot label',
      },
    ],
  }],
}

const decision = (extra = {}) => ({
  verdict: 'reject', rationale: 'each client reads a different message id',
  decided_by: 'bill', decided_at: '2026-07-30T00:00:00.000Z', evidence_refs: ['PR-16260'], ...extra,
})

describe('collapseArticleSlug', () => {
  it('is filesystem-safe and stable for the same key', () => {
    expect(collapseArticleSlug('subscription-localization-strings:localization-string'))
      .toBe('collapse-subscription-localization-strings-localization-string')
  })

  it('lowercases and strips leading/trailing separators', () => {
    expect(collapseArticleSlug('D:C')).toBe('collapse-d-c')
  })
})

describe('buildCollapseKnowledgeArticle', () => {
  const proposal = collectCollapseProposals(PARITY_SPINE)[0]
  const { slug, markdown } = buildCollapseKnowledgeArticle({
    featureId: 'BCIN-8194', key: proposal.key, decision: decision(), proposal,
  })

  it('slugs from the dimension:class key, not the feature id', () => {
    expect(slug).toBe('collapse-subscription-localization-strings-localization-string')
  })

  it('is valid frontmatter + body, parseable by the shared frontmatter reader', async () => {
    const { parse } = await import('../../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs')
    const { frontmatter, body } = parse(markdown)
    expect(frontmatter).toMatchObject({ type: 'domain', status: 'draft' })
    expect(body.length).toBeGreaterThan(0)
  })

  it('uses the canonical slash-delimited source identity for same-feature exclusion', async () => {
    const { parse } = await import('../../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs')
    const { frontmatter } = parse(markdown)

    expect(frontmatter.source).toBe('qa-plan-orchestrator/BCIN-8194')
  })

  it('names the verdict, the decider, and the rationale', () => {
    expect(markdown).toMatch(/REJECTED/)
    expect(markdown).toContain('bill')
    expect(markdown).toContain('each client reads a different message id')
  })

  it('cites the evidence', () => {
    expect(markdown).toContain('PR-16260')
  })

  it('flags a cross-surface (parity) claim in the body', () => {
    expect(markdown).toMatch(/cross-surface/i)
    expect(markdown).toContain('Library')
    expect(markdown).toContain('Workstation')
  })

  it('carries the dimension, class and surfaces as retrieval keywords', () => {
    expect(markdown).toMatch(/applies_to_keywords:.*subscription-localization-strings/)
    expect(markdown).toMatch(/applies_to_keywords:.*localization-string/)
  })

  it('only emits canonical-registry tags, never an invented one', async () => {
    const { CANONICAL_TAGS } = await import('../../../../strategy-knowledge/scripts/lib/article-schema/tagRegistry.mjs')
    const { parse } = await import('../../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs')
    const { frontmatter } = parse(markdown)
    for (const tag of frontmatter.tags ?? []) expect(CANONICAL_TAGS.has(tag)).toBe(true)
  })

  it('still renders a usable article when no matching proposal is given', () => {
    const { markdown: bare } = buildCollapseKnowledgeArticle({
      featureId: 'BCIN-9', key: 'd:c', decision: decision({ verdict: 'accept' }),
    })
    expect(bare).toMatch(/ACCEPTED/)
    expect(bare).toContain('each client reads a different message id')
  })
})
