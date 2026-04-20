// skills/strategy-knowledge/scripts/test/wikiRetrieval.minScore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { retrieve } from '../lib/wikiRetrieval.mjs'

function seedCatalog(knowledgeDir, entries) {
  mkdirSync(join(knowledgeDir, 'operational'), { recursive: true })
  for (const e of entries) {
    const filename = e.body_path.split('/').pop()
    const tagsYaml = Array.isArray(e.tags) ? `[${e.tags.join(', ')}]` : '[]'
    writeFileSync(
      join(knowledgeDir, 'operational', filename),
      `---\ntitle: ${e.title}\ntype: operational\ntags: ${tagsYaml}\nstatus: reviewed\ncreated_at: "2026-04-20T00:00:00Z"\nupdated_at: "2026-04-20T00:00:00Z"\n---\n\n${e.search_text || 'body'}`,
    )
  }
  writeFileSync(
    join(knowledgeDir, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'h', entries }),
  )
}

describe('wikiRetrieval.retrieve minScore option', () => {
  let knowledgeDir
  beforeEach(() => { knowledgeDir = mkdtempSync(join(tmpdir(), 'retrieval-minscore-')) })
  afterEach(() => { rmSync(knowledgeDir, { recursive: true, force: true }) })

  it('returns all eligible articles when minScore is not set (backward compatible)', async () => {
    seedCatalog(knowledgeDir, [
      { slug: 'high-score', title: 'Prompt File Import DataTransfer', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt file import datatransfer', body_path: 'operational/high-score.md' },
      { slug: 'low-score', title: 'Admin Modeling Application URL', type: 'operational', tags: ['library'], status: 'reviewed', search_text: 'admin modeling application url', body_path: 'operational/low-score.md' },
    ])
    const res = await retrieve(knowledgeDir, 'prompt library')
    expect(res.articles.length).toBe(2)
  })

  it('drops articles below minScore when option is set', async () => {
    seedCatalog(knowledgeDir, [
      { slug: 'high-score', title: 'Prompt File Import DataTransfer', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt file import datatransfer', body_path: 'operational/high-score.md' },
      { slug: 'low-score', title: 'Admin Modeling Application URL', type: 'operational', tags: ['library'], status: 'reviewed', search_text: 'admin modeling application url', body_path: 'operational/low-score.md' },
    ])
    // Query: 'prompt import library', minScore: 4
    // high-score: title hits 'prompt'(3)+'import'(3); tags hit 'prompt'(2)+'import'(2); search_text hits all = 12+ pts ≥ 4 → retained ✓
    // low-score: tag 'library'(2) + search_text 'library'(1) = 3 pts < 4 → rejected ✓
    // (rebuilt search_text always includes tags, so 'library' hits both tag and search_text for 3 pts total)
    const res = await retrieve(knowledgeDir, 'prompt import library', { minScore: 4 })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('high-score')
    expect(slugs).not.toContain('low-score')
  })

  it('returns rejectedArticles for below-threshold matches with score + matchedTerms', async () => {
    // Entry has tag 'library' and body text with 'library' → score = tag(2) + search_text(1) = 3 pts
    // minScore: 4 ensures score < minScore → rejected
    seedCatalog(knowledgeDir, [
      { slug: 'low-score', title: 'Admin Modeling URL', type: 'operational', tags: ['library'], status: 'reviewed', search_text: 'admin modeling url library', body_path: 'operational/low-score.md' },
    ])
    const res = await retrieve(knowledgeDir, 'library', { minScore: 4 })
    expect(res.articles).toEqual([])
    expect(res.rejectedArticles).toBeDefined()
    expect(res.rejectedArticles.length).toBe(1)
    expect(res.rejectedArticles[0].slug).toBe('low-score')
    expect(res.rejectedArticles[0].score).toBeGreaterThan(0)
    expect(res.rejectedArticles[0].matchedTerms).toContain('library')
  })

  it('exposes score and matchedTerms on retained articles', async () => {
    seedCatalog(knowledgeDir, [
      { slug: 'high-score', title: 'Prompt Import', type: 'operational', tags: ['prompt', 'import'], status: 'reviewed', search_text: 'prompt import', body_path: 'operational/high-score.md' },
    ])
    const res = await retrieve(knowledgeDir, 'prompt import', { minScore: 1 })
    expect(res.articles[0].score).toBeGreaterThan(0)
    expect(res.articles[0].matchedTerms.sort()).toEqual(['import', 'prompt'])
  })
})
