// Mirrored leaf test for scripts/lib/phase0/wikiKnowledgeRetrieval.mjs —
// retrieveWikiKnowledge is entirely non-fatal (wrapped in a top-level
// try/catch) and its real dependency (lib/wiki-retrieval.mjs) hits the local
// knowledge-catalog filesystem, so this mocks it at that true boundary. Zero
// coverage existed anywhere for this leaf before this file.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../../../../lib/wiki-retrieval.mjs', () => ({ loadRelevantKnowledge: vi.fn() }))

const { retrieveWikiKnowledge } = await import('../../lib/phase0/wikiKnowledgeRetrieval.mjs')
const { loadRelevantKnowledge } = await import('../../../../../lib/wiki-retrieval.mjs')

function buildContext() {
  const runDir = mkdtempSync(join(tmpdir(), 'wiki-retrieval-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  // feature_summary already set + no seed_confluence_url -> both non-fatal
  // enrichment sub-steps (jira summary, confluence title) are pure no-ops,
  // isolating this test to loadRelevantKnowledge's own contract.
  const task = { feature_summary: 'Advanced Sort on grid columns', seed_confluence_url: null }
  const run = {}
  return { runDir, task, run }
}

describe('retrieveWikiKnowledge', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('writes the wiki-knowledge artifact and stamps run fields when articles are found', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({
        status: 'ok',
        articles: [{ slug: 'capability-matrix-sort-ab12', title: 'Sort capability', body: 'details' }],
      })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      const artifactPath = join(runDir, 'context', 'wiki_knowledge_BCIN-1.md')
      expect(existsSync(artifactPath)).toBe(true)
      expect(readFileSync(artifactPath, 'utf8')).toContain('Wiki Knowledge Context — BCIN-1')
      expect(run.wiki_knowledge_article_count).toBe(1)
      expect(run.wiki_knowledge_slugs).toEqual(['capability-matrix-sort-ab12'])
      expect(run.wiki_knowledge_loaded_at).toBeTruthy()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('writes nothing and stamps no run fields when no articles are found', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockResolvedValue({ status: 'ok', articles: [] })

      await retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })

      expect(existsSync(join(runDir, 'context', 'wiki_knowledge_BCIN-1.md'))).toBe(false)
      expect(run.wiki_knowledge_loaded_at).toBeUndefined()
      expect(run.wiki_knowledge_article_count).toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('never throws when retrieval fails — degrades to a non-fatal skip', async () => {
    const { runDir, task, run } = buildContext()
    try {
      loadRelevantKnowledge.mockRejectedValue(new Error('knowledge catalog unreadable'))

      await expect(retrieveWikiKnowledge({ featureId: 'BCIN-1', runDir, task, run })).resolves.toBeUndefined()

      expect(existsSync(join(runDir, 'context', 'wiki_knowledge_BCIN-1.md'))).toBe(false)
      expect(run.wiki_knowledge_loaded_at).toBeUndefined()
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
