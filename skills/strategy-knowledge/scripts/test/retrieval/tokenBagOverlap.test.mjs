// skills/strategy-knowledge/scripts/test/retrieval/tokenBagOverlap.test.mjs
import { describe, it, expect } from 'vitest'
import { tokenize, countOverlap } from '../../lib/retrieval/tokenBagOverlap.mjs'

describe('tokenBagOverlap.tokenize (AC-TB-1..3, AC-T-1)', () => {
  it('lowercases, splits on non-alphanumeric ASCII, dedupes into a Set', () => {
    // ADR-0002 worked example
    const out = tokenize('Personal-View, dark_mode iOS!')
    expect(out instanceof Set).toBe(true)
    expect(Array.from(out).sort()).toEqual(['dark', 'ios', 'mode', 'personal', 'view'])
  })

  it('accepts an array of strings and joins on whitespace before splitting', () => {
    const out = tokenize(['Personal-View', 'dark_mode', 'iOS!'])
    expect(Array.from(out).sort()).toEqual(['dark', 'ios', 'mode', 'personal', 'view'])
  })

  it('accepts a Set<string> and re-tokenizes its members consistently (OQ-2 extension)', () => {
    const out = tokenize(new Set(['Personal-View', 'dark_mode']))
    expect(Array.from(out).sort()).toEqual(['dark', 'mode', 'personal', 'view'])
  })

  it('returns an empty Set for undefined, null, empty string, and empty array (AC-TB-3)', () => {
    expect(tokenize(undefined).size).toBe(0)
    expect(tokenize(null).size).toBe(0)
    expect(tokenize('').size).toBe(0)
    expect(tokenize([]).size).toBe(0)
  })

  it('filters out empty tokens produced by consecutive separators', () => {
    const out = tokenize('foo---bar')
    expect(Array.from(out).sort()).toEqual(['bar', 'foo'])
  })

  it('strips multi-byte / non-ASCII characters via the ASCII-only regex (AC-TB-2 design)', () => {
    // The regex /[^a-z0-9]+/ is ASCII-only by design — multi-byte chars round-trip to empty
    const out = tokenize('café 日本 test')
    expect(Array.from(out).sort()).toEqual(['caf', 'test'])
  })

  it('produces byte-identical output across repeated calls (AC-TB-6 determinism)', () => {
    const a = Array.from(tokenize('Personal-View dark_mode iOS')).sort()
    const b = Array.from(tokenize('Personal-View dark_mode iOS')).sort()
    expect(a).toEqual(b)
  })
})

describe('tokenBagOverlap.countOverlap (AC-TB-4..6)', () => {
  it('returns the cardinality of the set-intersection (not multiset) (AC-TB-4)', () => {
    const left = new Set(['a', 'b'])
    const right = new Set(['a', 'b']) // Sets dedupe — "right with duplicate a" is just Set(['a','b'])
    expect(countOverlap(left, right)).toBe(2)
  })

  it('returns 0 when there is no overlap', () => {
    expect(countOverlap(new Set(['a']), new Set(['b']))).toBe(0)
  })

  it('is commutative (AC-TB-5)', () => {
    const l = new Set(['a', 'b', 'c'])
    const r = new Set(['b', 'c', 'd'])
    expect(countOverlap(l, r)).toBe(countOverlap(r, l))
  })

  it('returns 0 for empty input on either side (AC-TB-5)', () => {
    expect(countOverlap(new Set(), new Set(['a']))).toBe(0)
    expect(countOverlap(new Set(['a']), new Set())).toBe(0)
    expect(countOverlap(new Set(), new Set())).toBe(0)
  })

  it('does not mutate either input Set (AC-TB-5 immutability)', () => {
    const l = new Set(['a', 'b'])
    const r = new Set(['b', 'c'])
    const lBefore = Array.from(l).sort()
    const rBefore = Array.from(r).sort()
    countOverlap(l, r)
    expect(Array.from(l).sort()).toEqual(lBefore)
    expect(Array.from(r).sort()).toEqual(rBefore)
  })

  it('produces deterministic output across repeated calls (AC-TB-6)', () => {
    const l = new Set(['x', 'y', 'z'])
    const r = new Set(['y', 'z', 'a'])
    const a = countOverlap(l, r)
    const b = countOverlap(l, r)
    expect(a).toBe(b)
    expect(a).toBe(2)
  })
})
