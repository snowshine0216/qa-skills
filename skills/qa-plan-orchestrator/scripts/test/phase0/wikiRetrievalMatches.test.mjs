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
})
