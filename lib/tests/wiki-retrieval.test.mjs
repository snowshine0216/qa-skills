// Unit tests for wiki-retrieval.mjs facade
// TDD: written before implementation.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { loadRelevantKnowledge } from '../wiki-retrieval.mjs'

function makeArticleMd(overrides = {}) {
  const fm = {
    title: overrides.title || 'Test Article',
    type: overrides.type || 'operational',
    tags: overrides.tags || '[selector]',
    source: 'qa-browser-test/BCIN-0001',
    status: 'reviewed',
    created_at: '2026-04-14T10:00:00Z',
    updated_at: '2026-04-14T10:00:00Z',
  }
  const fmLines = Object.entries(fm).map(([k, v]) => `${k}: ${v}`)
  const body = overrides.body || '# Article\n\nContent about selectors and testing.'
  return `---\n${fmLines.join('\n')}\n---\n\n${body}`
}

describe('wiki-retrieval facade: loadRelevantKnowledge', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'wiki-facade-test-'))
    mkdirSync(join(tmpDir, 'operational'), { recursive: true })
    mkdirSync(join(tmpDir, 'domain'), { recursive: true })
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('returns unavailable status when knowledge dir does not exist', async () => {
    const result = await loadRelevantKnowledge({
      knowledgeDir: join(tmpDir, 'nonexistent'),
      queryTexts: ['login'],
    })
    expect(result.status).toBe('unavailable')
    expect(result.articles).toEqual([])
    expect(result.warnings.length).toBeGreaterThan(0)
  })

  it('returns ok status with empty articles when catalog is missing (lazy rebuild)', async () => {
    // tmpDir exists but no _catalog.json — lazy rebuild creates an empty catalog
    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['login'],
    })
    expect(result.status).toBe('ok')
    expect(result.articles).toEqual([])
  })

  it('returns ok or degraded status with articles when query matches', async () => {
    writeFileSync(
      join(tmpDir, 'operational', 'login-flow.md'),
      makeArticleMd({ title: 'Login Flow', body: '# Login Flow\n\nLogin selectors.' })
    )
    const catalog = {
      schema_version: 1,
      content_hash: 'test-hash',
      entries: [
        {
          slug: 'login-flow',
          title: 'Login Flow',
          type: 'operational',
          tags: ['login', 'selector'],
          status: 'reviewed',
          search_text: 'login flow selector authentication',
          body_path: 'operational/login-flow.md',
        },
      ],
    }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['login selector'],
    })
    // Catalog may be detected as stale (test-hash vs computed hash) → 'degraded' is valid
    expect(['ok', 'degraded']).toContain(result.status)
    expect(result.articles.length).toBeGreaterThan(0)
    expect(result.articles[0].slug).toBe('login-flow')
  })

  it('returns ok status with empty articles when no matches found', async () => {
    const catalog = {
      schema_version: 1,
      content_hash: 'test-hash',
      entries: [],
    }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['login'],
    })
    // No articles but catalog exists — ok or degraded
    expect(['ok', 'degraded']).toContain(result.status)
    expect(result.articles).toEqual([])
  })

  it('articles have the defined shape: slug, title, type, tags, body, status', async () => {
    writeFileSync(
      join(tmpDir, 'operational', 'selector-patterns.md'),
      makeArticleMd({ title: 'Selector Patterns', tags: '[selector, report]' })
    )
    const catalog = {
      schema_version: 1,
      content_hash: 'test-hash',
      entries: [
        {
          slug: 'selector-patterns',
          title: 'Selector Patterns',
          type: 'operational',
          tags: ['selector', 'report'],
          status: 'reviewed',
          search_text: 'selector patterns report css locator',
          body_path: 'operational/selector-patterns.md',
        },
      ],
    }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['selector report'],
    })
    expect(result.articles.length).toBeGreaterThan(0)
    const article = result.articles[0]
    expect(article).toHaveProperty('slug')
    expect(article).toHaveProperty('title')
    expect(article).toHaveProperty('type')
    expect(article).toHaveProperty('tags')
    expect(article).toHaveProperty('body')
    expect(article).toHaveProperty('status')
  })

  it('respects limit option', async () => {
    const entries = Array.from({ length: 8 }, (_, i) => ({
      slug: `article-${i}`,
      title: `Article ${i}`,
      type: 'operational',
      tags: ['selector'],
      status: 'reviewed',
      search_text: `selector article content item ${i}`,
      body_path: `operational/article-${i}.md`,
    }))
    const catalog = { schema_version: 1, content_hash: 'test-hash', entries }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['selector'],
      limit: 3,
    })
    expect(result.articles.length).toBeLessThanOrEqual(3)
  })

  it('respects type option to filter articles', async () => {
    const catalog = {
      schema_version: 1,
      content_hash: 'test-hash',
      entries: [
        {
          slug: 'domain-article',
          title: 'Domain Article',
          type: 'domain',
          tags: ['api'],
          status: 'reviewed',
          search_text: 'api domain',
          body_path: 'domain/domain-article.md',
        },
        {
          slug: 'op-article',
          title: 'Operational Article',
          type: 'operational',
          tags: ['selector'],
          status: 'reviewed',
          search_text: 'selector operational',
          body_path: 'operational/op-article.md',
        },
      ],
    }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['article'],
      type: 'operational',
    })
    for (const a of result.articles) {
      expect(a.type).toBe('operational')
    }
  })

  it('handles multiple queryTexts by joining them', async () => {
    writeFileSync(
      join(tmpDir, 'operational', 'feature-flow.md'),
      makeArticleMd({ title: 'Feature Flow', body: '# Feature Flow\n\nSession login patterns.' })
    )
    const catalog = {
      schema_version: 1,
      content_hash: 'test-hash',
      entries: [
        {
          slug: 'feature-flow',
          title: 'Feature Flow',
          type: 'operational',
          tags: ['login', 'session'],
          status: 'reviewed',
          search_text: 'feature flow session login',
          body_path: 'operational/feature-flow.md',
        },
      ],
    }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['BCIN-2681', 'feature flow', 'login session'],
    })
    // Should find the article because "feature flow" + "login session" match
    expect(result.articles.length).toBeGreaterThan(0)
  })

  it('returns ok status (not error) when queryTexts is empty', async () => {
    const catalog = { schema_version: 1, content_hash: 'test-hash', entries: [] }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: [],
    })
    expect(result.articles).toEqual([])
    // Should not throw or return unavailable just because query is empty
    expect(['ok', 'degraded']).toContain(result.status)
  })

  it('filters out falsy queryTexts entries', async () => {
    const catalog = { schema_version: 1, content_hash: 'test-hash', entries: [] }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    // Should not throw with nulls/undefined in the array
    await expect(
      loadRelevantKnowledge({
        knowledgeDir: tmpDir,
        queryTexts: [null, undefined, '', 'selector'],
      })
    ).resolves.toBeDefined()
  })

  it('returns ok status with fresh results when catalog is stale (lazy rebuild)', async () => {
    // Write an article that doesn't match the catalog's content_hash
    writeFileSync(
      join(tmpDir, 'operational', 'new-article.md'),
      makeArticleMd({ title: 'New Article' })
    )
    const catalog = {
      schema_version: 1,
      content_hash: 'stale-hash-that-does-not-match',
      entries: [],
    }
    writeFileSync(join(tmpDir, '_catalog.json'), JSON.stringify(catalog))

    const result = await loadRelevantKnowledge({
      knowledgeDir: tmpDir,
      queryTexts: ['article'],
    })
    // Lazy rebuild: stale catalog is rebuilt, fresh article is found
    expect(result.status).toBe('ok')
    expect(result.articles.length).toBe(1)
    expect(result.articles[0].slug).toBe('new-article')
  })

  it('warnings are category-tagged strings when knowledge dir is missing', async () => {
    // Non-existent knowledge dir → facade emits [catalog:missing] warning before attempting retrieve
    const result = await loadRelevantKnowledge({
      knowledgeDir: join(tmpDir, 'nonexistent'),
      queryTexts: ['login'],
    })
    for (const w of result.warnings) {
      expect(typeof w).toBe('string')
    }
    // At least one warning should be category-tagged
    const tagged = result.warnings.filter(w => w.match(/\[[a-z:]+\]/))
    expect(tagged.length).toBeGreaterThan(0)
  })
})
