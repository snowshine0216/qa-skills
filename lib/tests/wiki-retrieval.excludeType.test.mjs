import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRelevantKnowledge } from '../wiki-retrieval.mjs'

// Helper: lay down a 3-article catalog (1 domain, 1 cross_functional universal, 1 cross_functional domain-tagged)
function seedCatalog(dir) {
  const mk = (sub, slug, type, body, frontmatter = {}) => {
    const fmDir = join(dir, sub)
    mkdirSync(fmDir, { recursive: true })
    const fm = ['---',
      `title: ${slug}`,
      `slug: ${slug}`,
      `type: ${type}`,
      `status: published`,
      ...(frontmatter.tags ? [`tags: [${frontmatter.tags.join(', ')}]`] : []),
      ...(frontmatter.applies_to_keywords ? [`applies_to_keywords: [${frontmatter.applies_to_keywords.join(', ')}]`] : []),
      ...(frontmatter.universal ? [`universal: ${frontmatter.universal}`] : []),
      '---', '', body, ''].join('\n')
    writeFileSync(join(fmDir, `${slug}.md`), fm)
  }
  mk('domain', 'd1', 'domain', 'domain body')
  mk('cross_functional', 'xf_universal', 'cross_functional', 'xf universal body', { applies_to_keywords: [] })
  mk('cross_functional', 'xf_scoped', 'cross_functional', 'xf scoped body', { applies_to_keywords: ['alpha'] })
}

describe('loadRelevantKnowledge facade — excludeType / keywords thread-through (AC-P0-1, AC-P0-4)', () => {
  let tmp
  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'wr-facade-'))
    seedCatalog(tmp)
    // Build catalog index — strategy-knowledge's retrieve() needs catalog.json
    // (delegated to engine; facade just forwards). Engine's own indexer auto-runs on missing index.
  })
  afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

  it('excludeType: cross_functional → only domain article returned', async () => {
    const { articles } = await loadRelevantKnowledge({
      knowledgeDir: tmp,
      queryTexts: ['domain body'],
      excludeType: 'cross_functional',
      limit: 10,
    })
    const slugs = articles.map(a => a.slug)
    expect(slugs).toContain('d1')
    expect(slugs).not.toContain('xf_universal')
    expect(slugs).not.toContain('xf_scoped')
  })

  it('excludeType: domain → only cross_functional articles returned (symmetric)', async () => {
    const { articles } = await loadRelevantKnowledge({
      knowledgeDir: tmp,
      queryTexts: [],
      type: 'cross_functional',
      includeUniversal: true,
      excludeType: 'domain',
      limit: 10,
    })
    const slugs = articles.map(a => a.slug)
    expect(slugs).not.toContain('d1')
  })

  it('keywords + minOverlap thread-through: keyword-bag mode active when keywords provided', async () => {
    const { articles } = await loadRelevantKnowledge({
      knowledgeDir: tmp,
      queryTexts: [],
      type: 'cross_functional',
      keywords: ['alpha', 'beta'],
      minOverlap: 1,
      includeUniversal: true,
      limit: 10,
    })
    const slugs = articles.map(a => a.slug)
    // xf_scoped matches via applies_to_keywords:[alpha]; xf_universal matches via universal flag
    expect(slugs).toEqual(expect.arrayContaining(['xf_universal', 'xf_scoped']))
  })
})
