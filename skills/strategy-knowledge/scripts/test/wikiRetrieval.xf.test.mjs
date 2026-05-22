// skills/strategy-knowledge/scripts/test/wikiRetrieval.xf.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { retrieve } from '../lib/wikiRetrieval.mjs'

function makeKbRoot() {
  return mkdtempSync(join(tmpdir(), 'wiki-xf-retrieval-'))
}

// Synthetic XF tree per spec AC-T-2:
// universal: applies_to_keywords: [] (bypasses overlap)
// overlap-3: applies_to_keywords: [personal, view, dark, mode] → overlaps 'personal view dark' = 3 tokens
// overlap-1: applies_to_keywords: [random] → overlaps 'personal view dark' = 0 tokens (named for the test's threshold)
// strict-floor: applies_to_keywords: [view], minimum_keyword_overlap: 5 (stricter than CLI default)
function seedXfTree(kb) {
  mkdirSync(join(kb, 'cross_functional'), { recursive: true })
  writeFileSync(join(kb, 'cross_functional', 'universal.md'),
    '---\ntype: cross_functional\ntitle: Universal Pattern\nstatus: published\ntier: universal\napplies_to_keywords: []\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'overlap-3.md'),
    '---\ntype: cross_functional\ntitle: Overlap3\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [personal, view, dark, mode]\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'overlap-1.md'),
    '---\ntype: cross_functional\ntitle: Overlap1\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [random]\n---\nbody')
  writeFileSync(join(kb, 'cross_functional', 'strict-floor.md'),
    '---\ntype: cross_functional\ntitle: Strict\nstatus: published\ntier: domain_tagged\napplies_to_keywords: [view]\nminimum_keyword_overlap: 5\n---\nbody')
}

describe('wikiRetrieval — token-bag filter (AC-WR-1..5)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('accepts opts.keywords as a string and runs the token-bag pipeline', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'personal view dark',
      minOverlap: 2,
      includeUniversal: true,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug).sort()
    expect(slugs).toEqual(['overlap-3', 'universal'])
  })

  it('accepts opts.keywords as a Set<string> directly', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: new Set(['personal', 'view', 'dark']),
      minOverlap: 2,
      includeUniversal: true,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug).sort()
    expect(slugs).toEqual(['overlap-3', 'universal'])
  })

  it('drops the overlap-1 article below the min-overlap floor', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'personal view dark',
      minOverlap: 2,
      includeUniversal: false,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).not.toContain('overlap-1')
    expect(slugs).not.toContain('universal') // includeUniversal: false
    expect(slugs).toContain('overlap-3')
  })

  it('honors per-article minimum_keyword_overlap as a stricter floor (AC-WR-3 Math.max)', async () => {
    seedXfTree(kb)
    // CLI minOverlap=1; strict-floor has minimum_keyword_overlap: 5 in frontmatter.
    // Even though 'view' would overlap by 1 with --keywords 'view', the per-article
    // floor of 5 dominates → strict-floor drops.
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'view',
      minOverlap: 1,
      includeUniversal: false,
      limit: 10,
    })
    expect(res.articles.map(a => a.slug)).not.toContain('strict-floor')
  })

  it('AC-WR-2: opts.excludeType drops entries of that type from eligibility', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\nstatus: published\ntags: [foo]\n---\nbody')
    seedXfTree(kb)
    const res = await retrieve(kb, 'foo', { excludeType: 'cross_functional', limit: 10 })
    expect(res.articles.every(a => a.type !== 'cross_functional')).toBe(true)
  })

  it('AC-WR-4: opts.includeUniversal alone (no keywords) returns ONLY universal articles', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      includeUniversal: true,
      limit: 10,
    })
    expect(res.articles.map(a => a.slug)).toEqual(['universal'])
  })

  it('AC-WR-5: with both query and keywords, token-bag filter runs first, then scoreEntry ranks survivors', async () => {
    seedXfTree(kb)
    // Search by query "overlap" (matches title "Overlap3" + "Overlap1") AND keywords excluding overlap-1
    const res = await retrieve(kb, 'overlap', {
      type: 'cross_functional',
      keywords: 'personal view',
      minOverlap: 1,
      includeUniversal: false,
      limit: 10,
    })
    const slugs = res.articles.map(a => a.slug)
    expect(slugs).toContain('overlap-3')
    expect(slugs).not.toContain('overlap-1')
  })

  it('AC-WR-5: matchedTerms includes overlap tokens when only keywords are set', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'personal view',
      minOverlap: 1,
      includeUniversal: false,
      limit: 10,
    })
    const overlap3 = res.articles.find(a => a.slug === 'overlap-3')
    expect(overlap3).toBeDefined()
    expect(new Set(overlap3.matchedTerms)).toEqual(new Set(['personal', 'view']))
  })
})

describe('wikiRetrieval — empty reservoir determinism (AC-WR-7)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('returns articles: [] with no throw when no cross_functional dir exists', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\nstatus: published\n---\n')
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'a b c',
      minOverlap: 2,
      includeUniversal: true,
      limit: 10,
    })
    expect(res.articles).toEqual([])
    expect(res.rejectedArticles).toEqual([])
    expect(typeof res.stale).toBe('boolean')
    // No throw, no LLM, no fallback ranking branch.
  })

  it('returns articles: [] when no token overlap reaches the floor and includeUniversal is false', async () => {
    seedXfTree(kb)
    const res = await retrieve(kb, '', {
      type: 'cross_functional',
      keywords: 'no-such-keyword',
      minOverlap: 2,
      includeUniversal: false,
      limit: 10,
    })
    expect(res.articles).toEqual([])
  })
})

describe('wikiRetrieval — telemetry mode field (AC-WR-6)', () => {
  let kb
  beforeEach(() => { kb = makeKbRoot() })
  afterEach(() => { rmSync(kb, { recursive: true, force: true }) })

  it('writes mode=keywords when only keywords are set', async () => {
    seedXfTree(kb)
    await retrieve(kb, '', { type: 'cross_functional', keywords: 'view', includeUniversal: true, limit: 5 })
    const logPath = join(kb, '_retrieval.log.jsonl')
    expect(existsSync(logPath)).toBe(true)
    const lines = readFileSync(logPath, 'utf-8').trim().split('\n')
    const last = JSON.parse(lines[lines.length - 1])
    expect(last.mode).toBe('keywords')
  })

  it('writes mode=query when only query is set (backward-compat)', async () => {
    mkdirSync(join(kb, 'domain'), { recursive: true })
    writeFileSync(join(kb, 'domain', 'd.md'),
      '---\ntype: domain\ntitle: D\nstatus: published\n---\n')
    await retrieve(kb, 'D', { limit: 5 })
    const lines = readFileSync(join(kb, '_retrieval.log.jsonl'), 'utf-8').trim().split('\n')
    const last = JSON.parse(lines[lines.length - 1])
    expect(last.mode).toBe('query')
  })

  it('writes mode=query+keywords when both are set', async () => {
    seedXfTree(kb)
    await retrieve(kb, 'Overlap', { type: 'cross_functional', keywords: 'personal', minOverlap: 1, limit: 5 })
    const lines = readFileSync(join(kb, '_retrieval.log.jsonl'), 'utf-8').trim().split('\n')
    const last = JSON.parse(lines[lines.length - 1])
    expect(last.mode).toBe('query+keywords')
  })
})
