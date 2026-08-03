// S10 finding #6. wikiRetrieval scores every candidate article and records
// which query terms matched, then retrieveWikiKnowledge threw both away and
// persisted a bare slug list. That made a bad retrieval unfalsifiable after
// the fact: `wiki_knowledge_slugs: [a, b, c]` cannot tell you whether c
// scraped in on one incidental token or dominated the ranking, and phase 3 is
// gated on dispositioning exactly those slugs.
//
// Persisting score + matchedTerms alongside the slug is the whole fix. Mocked
// at the same true boundary as its sibling test (lib/wiki-retrieval.mjs hits
// the local knowledge catalog).
import { describe, it, expect, vi, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../../../../lib/wiki-retrieval.mjs', () => ({ loadRelevantKnowledge: vi.fn() }))
// Only the network-touching function is replaced. The outcome constants are
// kept REAL — the enricher classifies against all six of them at module load,
// and a mock that lists a subset silently poisons the classifier's Set with
// `undefined`.
vi.mock('../../../../../lib/jira/issueSummaryFetcher.mjs', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchIssueSummaryOutcome: vi.fn(),
}))

const { retrieveWikiKnowledge } = await import('../../lib/phase0/wikiKnowledgeRetrieval.mjs')
const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')

function buildContext() {
  const runDir = mkdtempSync(join(tmpdir(), 'wiki-matches-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  return {
    runDir,
    task: { feature_summary: 'Advanced Sort on grid columns', seed_confluence_url: null },
    run: {},
  }
}

describe('retrieveWikiKnowledge — retrieval provenance (finding #6)', () => {
  afterEach(() => { vi.clearAllMocks() })

  it('persists score and matchedTerms per retrieved article, in rank order', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [
          { slug: 'sort-capability-ab12', title: 'Sort', body: 'x', score: 7, matchedTerms: ['sort', 'grid'] },
          { slug: 'grid-columns-cd34', title: 'Columns', body: 'y', score: 2, matchedTerms: ['grid'] },
        ],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(run.wiki_knowledge_matches).toEqual([
        { slug: 'sort-capability-ab12', score: 7, matchedTerms: ['sort', 'grid'] },
        { slug: 'grid-columns-cd34', score: 2, matchedTerms: ['grid'] },
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('keeps wiki_knowledge_slugs byte-identical — phase 3 gating reads it', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [
          { slug: 'sort-capability-ab12', title: 'Sort', body: 'x', score: 7, matchedTerms: ['sort'] },
          { slug: 'grid-columns-cd34', title: 'Columns', body: 'y', score: 2, matchedTerms: ['grid'] },
        ],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(run.wiki_knowledge_slugs).toEqual(['sort-capability-ab12', 'grid-columns-cd34'])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('records an unscored article without inventing a score', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{ slug: 'legacy-article-ef56', title: 'Legacy', body: 'z' }],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(run.wiki_knowledge_matches).toEqual([
        { slug: 'legacy-article-ef56', score: null, matchedTerms: [] },
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists same-feature score adjustments and rejected-article reasons', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{
          slug: 'prior-BCIN-1', title: 'Prior', body: 'x', score: 8,
          matchedTerms: ['bcin-1', 'sort'],
          scoreAdjustments: [{ code: 'same_feature_prior_output', scoreBefore: 16, scoreAfter: 8 }],
        }],
        rejectedArticles: [{
          slug: 'stopword-noise', score: 0, matchedTerms: [],
          reason: 'no_substantive_overlap', scoreAdjustments: [],
        }],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(run.wiki_knowledge_matches[0].scoreAdjustments).toEqual([
        { code: 'same_feature_prior_output', scoreBefore: 16, scoreAfter: 8 },
      ])
      expect(run.wiki_knowledge_rejections).toEqual([{
        slug: 'stopword-noise', score: 0, matchedTerms: [], reason: 'no_substantive_overlap',
      }])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('persists source-labeled queries and complete selected/rejected decisions', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{
          slug: 'selected', title: 'Selected', body: 'x', score: 12, matchedTerms: ['sort', 'grid'],
          coverageRatio: 0.5, documentFrequency: { sort: 1 },
          scoreContributions: [{ term: 'sort', field: 'title', value: 3 }],
          acceptanceGate: { accepted: true, gate: 'coherent_multi_term', reason: null },
        }],
        rejectedArticles: [{
          slug: 'rejected', title: 'Rejected', score: 2, matchedTerms: ['grid'],
          coverageRatio: 0.1, rejectionReason: 'insufficient_coherent_overlap',
          acceptanceGate: { accepted: false, gate: 'coherent_multi_term', reason: 'insufficient_coherent_overlap' },
        }],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(run.wiki_query_sources).toEqual([
        { source: 'feature_key', text: 'BCIN-1' },
        { source: 'jira_summary', text: 'Advanced Sort on grid columns' },
      ])
      expect(loadRelevantKnowledge).toHaveBeenCalledWith(expect.objectContaining({ querySources: run.wiki_query_sources }))
      expect(run.wiki_retrieval_decisions).toEqual([
        expect.objectContaining({ slug: 'selected', disposition: 'selected', coverageRatio: 0.5 }),
        expect.objectContaining({ slug: 'rejected', disposition: 'rejected', rejectionReason: 'insufficient_coherent_overlap' }),
      ])
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
