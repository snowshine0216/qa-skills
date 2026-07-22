// skills/strategy-knowledge/scripts/test/retrieval/wikiRetrieval.minScore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { retrieve } from '../../lib/retrieval/wikiRetrieval.mjs'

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

describe('wikiRetrieval.retrieve word-boundary matching', () => {
  let knowledgeDir
  beforeEach(() => { knowledgeDir = mkdtempSync(join(tmpdir(), 'retrieval-word-boundary-')) })
  afterEach(() => { rmSync(knowledgeDir, { recursive: true, force: true }) })

  it('does not let a short query term match longer words as a substring', async () => {
    // Without word boundaries, "browse" would erroneously match the tag
    // "browser-automation" (substring) and the title "Browser testing", inflating
    // scores for tangentially-related articles.
    seedCatalog(knowledgeDir, [
      { slug: 'tangential', title: 'Browser testing patterns', type: 'operational', tags: ['browser-automation'], status: 'reviewed', search_text: 'browser automation testing patterns', body_path: 'operational/tangential.md' },
      { slug: 'direct', title: 'Browse values button flow', type: 'operational', tags: ['browse', 'prompt'], status: 'reviewed', search_text: 'browse values button flow prompt', body_path: 'operational/direct.md' },
    ])
    const res = await retrieve(knowledgeDir, 'browse')
    const direct = res.articles.find(a => a.slug === 'direct')
    const tangential = res.articles.find(a => a.slug === 'tangential')
    // Direct match uses the exact word "browse" — retained with real score.
    expect(direct).toBeDefined()
    expect(direct.matchedTerms).toContain('browse')
    // Tangential article never contains the word "browse" as a standalone word,
    // only as a prefix of "browser" — it should NOT match.
    expect(tangential).toBeUndefined()
  })

  it('matches a query term against a tag component after splitting on hyphens', async () => {
    // Tag "file-import" should match query terms "file" and "import" individually
    // (via component-level equality), plus the full tag "file-import".
    seedCatalog(knowledgeDir, [
      { slug: 'compound-tag', title: 'File import flow', type: 'operational', tags: ['file-import', 'prompt'], status: 'reviewed', search_text: 'file import flow prompt', body_path: 'operational/compound-tag.md' },
    ])
    const res = await retrieve(knowledgeDir, 'file import')
    expect(res.articles[0].matchedTerms.sort()).toEqual(['file', 'import'])
    // Title (3) + tag-component (2) + search_text (1) = 6 per term, × 2 terms = 12
    expect(res.articles[0].score).toBe(12)
  })

  it('does not let a 1-character or 2-character query term match as a substring', async () => {
    // Historically "e" or "g" would match any title containing the letter "e" or "g".
    // Word-boundary matching prevents this unless the article literally uses them
    // as standalone tokens (rare).
    seedCatalog(knowledgeDir, [
      { slug: 'mentions-letters', title: 'Engineering guidelines', type: 'operational', tags: ['engineering'], status: 'reviewed', search_text: 'engineering guidelines and governance practices', body_path: 'operational/mentions-letters.md' },
    ])
    const res = await retrieve(knowledgeDir, 'e g')
    // Neither "e" nor "g" appears as a standalone word in the article.
    expect(res.articles).toEqual([])
  })
})
