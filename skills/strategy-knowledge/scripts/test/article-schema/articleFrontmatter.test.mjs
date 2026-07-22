// skills/strategy-knowledge/scripts/test/article-schema/articleFrontmatter.test.mjs
import { describe, it, expect } from 'vitest'
import { parse, serialize, ARTICLE_TYPES, isValidArticleType } from '../../lib/article-schema/articleFrontmatter.mjs'

describe('articleFrontmatter — cross_functional type (AC-FM-1, AC-FM-2)', () => {
  it('parses type: cross_functional with no warning or error', () => {
    const md = '---\ntype: cross_functional\ntitle: P\n---\nbody'
    const { frontmatter, body } = parse(md)
    expect(frontmatter.type).toBe('cross_functional')
    // body starts immediately after the closing ---\n
    expect(body).toBe('\nbody')
  })

  it('round-trips a cross_functional object byte-identically through parse(serialize(...))', () => {
    const original = { type: 'cross_functional', title: 'P', tags: ['a', 'b'] }
    const serialized = serialize(original, '\nbody\n')
    const { frontmatter } = parse(serialized)
    expect(frontmatter).toEqual(original)
  })
})

describe('articleFrontmatter — backward compatibility (AC-FM-3)', () => {
  it('parses type: domain identically to today', () => {
    const md = '---\ntype: domain\ntitle: Login\ntags: [login, auth]\n---\n\n# body\n'
    const { frontmatter, body } = parse(md)
    expect(frontmatter).toEqual({ type: 'domain', title: 'Login', tags: ['login', 'auth'] })
    // body starts immediately after the closing ---\n; the blank line is preserved
    expect(body).toBe('\n\n# body\n')
  })

  it('parses type: operational identically to today', () => {
    const md = '---\ntype: operational\ntitle: Sess\n---\nx'
    const { frontmatter } = parse(md)
    expect(frontmatter.type).toBe('operational')
  })

  it('serializes a domain article byte-identically through parse(serialize(...))', () => {
    const original = { type: 'domain', title: 'Login', tags: ['login'] }
    const round = parse(serialize(original, 'body\n')).frontmatter
    expect(round).toEqual(original)
  })
})

describe('articleFrontmatter — ARTICLE_TYPES + isValidArticleType (AC-FM-4, AC-T-1)', () => {
  it('exports ARTICLE_TYPES as the canonical frozen enum', () => {
    expect(ARTICLE_TYPES).toEqual(['domain', 'operational', 'cross_functional'])
    expect(Object.isFrozen(ARTICLE_TYPES)).toBe(true)
  })

  it('isValidArticleType accepts the three canonical values', () => {
    expect(isValidArticleType('domain')).toBe(true)
    expect(isValidArticleType('operational')).toBe(true)
    expect(isValidArticleType('cross_functional')).toBe(true)
  })

  it('isValidArticleType rejects unknown / nullish values', () => {
    expect(isValidArticleType('foo')).toBe(false)
    expect(isValidArticleType(undefined)).toBe(false)
    expect(isValidArticleType(null)).toBe(false)
    expect(isValidArticleType('')).toBe(false)
  })
})
