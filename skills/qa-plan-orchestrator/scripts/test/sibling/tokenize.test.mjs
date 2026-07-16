import { describe, it, expect } from 'vitest'
import { tokenize, GENERIC_TOKENS, extractPhrases, distinctiveTokens, computeIdf } from '../../lib/sibling/tokenize.mjs'

describe('GENERIC_TOKENS', () => {
  it('is a Set containing at least the spec-named corpus-common framing words', () => {
    expect(GENERIC_TOKENS).toBeInstanceOf(Set)
    for (const word of ['ability', 'support', 'enhance', 'enhancement', 'report', 'library', 'object', 'display', 'feature', 'grid']) {
      expect(GENERIC_TOKENS.has(word)).toBe(true)
    }
  })
})

describe('tokenize', () => {
  it('applies Unicode NFKC normalization (full-width chars fold to ASCII)', () => {
    // Ａｂｉ... = full-width "Ability"
    const fullWidth = 'Ａｂｉｌｉｔｙ'
    expect(tokenize(fullWidth)).toEqual(['ability'])
  })

  it('lowercases and turns punctuation into whitespace, then collapses whitespace', () => {
    expect(tokenize('Auto_Bump!!  Now.')).toEqual(['auto', 'bump', 'now'])
  })

  it('splits ordinary hyphenated words (no digit suffix) at the hyphen', () => {
    expect(tokenize('well-known object-browser')).toEqual(['well', 'known', 'object', 'browser'])
  })

  it('dedupes exact-match tokens, preserving first-seen order', () => {
    expect(tokenize('the the object Object')).toEqual(['the', 'object'])
  })

  it('keeps a Jira key atomic (does not split on the internal hyphen/digits)', () => {
    expect(tokenize('See BCIN-8171 for details')).toEqual(['see', 'bcin-8171', 'for', 'details'])
  })

  it('keeps multiple distinct Jira keys atomic within the same text', () => {
    expect(tokenize('BCIN-8171 relates to BCIN-9006')).toEqual(['bcin-8171', 'relates', 'to', 'bcin-9006'])
  })

  it('empty/whitespace input yields an empty array', () => {
    expect(tokenize('')).toEqual([])
    expect(tokenize('   ')).toEqual([])
  })
})

describe('distinctiveTokens', () => {
  it('drops generic tokens and tokens shorter than 3 characters', () => {
    const tokens = ['ability', 'the', 'to', 'ui', 'browser', 'information']
    expect(distinctiveTokens(tokens, { generic: GENERIC_TOKENS })).toEqual(['browser', 'information'])
  })

  it('does not mutate the input array', () => {
    const tokens = ['ability', 'browser']
    const snapshot = [...tokens]
    distinctiveTokens(tokens, { generic: GENERIC_TOKENS })
    expect(tokens).toEqual(snapshot)
  })
})

describe('extractPhrases', () => {
  it('orders phrases longer-first, then by first source occurrence, then lexically', () => {
    const sources = [{ tokens: ['foo', 'bar', 'baz', 'qux'], wholeValue: false }]
    const result = extractPhrases(sources, { generic: GENERIC_TOKENS })
    expect(result).toEqual(['foo bar baz', 'bar baz qux', 'foo bar', 'bar baz', 'baz qux'])
  })

  it('skips windows where every token is generic', () => {
    const sources = [{ tokens: ['ability', 'the', 'to'], wholeValue: false }]
    expect(extractPhrases(sources, { generic: GENERIC_TOKENS })).toEqual([])
  })

  it('keeps a window containing at least one non-generic token', () => {
    const sources = [{ tokens: ['the', 'object', 'browser'], wholeValue: false }]
    const result = extractPhrases(sources, { generic: GENERIC_TOKENS })
    expect(result).toContain('object browser')
  })

  it('adds the full value as a phrase for wholeValue sources longer than a trigram', () => {
    const wholeValueSources = [{ tokens: ['alpha', 'beta', 'gamma', 'delta'], wholeValue: true }]
    const withWhole = extractPhrases(wholeValueSources, { generic: GENERIC_TOKENS })
    expect(withWhole).toContain('alpha beta gamma delta')

    const plainSources = [{ tokens: ['alpha', 'beta', 'gamma', 'delta'], wholeValue: false }]
    const withoutWhole = extractPhrases(plainSources, { generic: GENERIC_TOKENS })
    expect(withoutWhole).not.toContain('alpha beta gamma delta')
  })

  it('extracts the literal contiguous bigrams from the real BCIN-8171 summary text', () => {
    // "Ability to display the objects information in Library Report object browser."
    const tokens = ['ability', 'to', 'display', 'the', 'objects', 'information', 'in', 'library', 'report', 'object', 'browser']
    const result = extractPhrases([{ tokens, wholeValue: false }], { generic: GENERIC_TOKENS })
    expect(result).toContain('objects information')
    expect(result).toContain('object browser')
  })

  it('does not mutate its inputs and returns a new array', () => {
    const sources = [{ tokens: ['foo', 'bar', 'baz'], wholeValue: false }]
    const snapshot = JSON.parse(JSON.stringify(sources))
    extractPhrases(sources, { generic: GENERIC_TOKENS })
    expect(sources).toEqual(snapshot)
  })
})

describe('computeIdf', () => {
  it('computes idf(t) = ln((N+1)/(df+1)) + 1 over title+excerpt binary token presence', () => {
    const catalogRows = [
      { title: 'Object Browser Grid', excerpt: 'sort feature' },
      { title: 'Object Browser', excerpt: '' },
      { title: 'Random Page', excerpt: 'unrelated' },
    ]
    const idf = computeIdf(catalogRows)
    expect(idf).toBeInstanceOf(Map)
    // 'object' appears in rows 1 and 2 -> df=2, N=3
    expect(idf.get('object')).toBeCloseTo(Math.log(4 / 3) + 1, 10)
    // 'random' appears only in row 3 -> df=1
    expect(idf.get('random')).toBeCloseTo(Math.log(4 / 2) + 1, 10)
  })

  it('returns an empty map for an empty catalog', () => {
    const idf = computeIdf([])
    expect(idf.size).toBe(0)
  })
})
