import { describe, it, expect } from 'vitest'
import { queryCore, tokenize, overlapScore } from '../lib/queryCore.mjs'

const obj = (over) => ({
  name: 'x', object_type: 'report', folder_path: 'Shared Reports', feature_tags: [], ...over,
})
const inv = (objects) => ({ env: {}, objects })

describe('tokenize', () => {
  it('lower-cases and splits on non-alphanumerics', () => {
    expect(tokenize('Prompted Report - BCED_4819')).toEqual(['prompted', 'report', 'bced', '4819'])
  })
})

describe('overlapScore', () => {
  it('counts shared distinct tokens', () => {
    expect(overlapScore(['prompted', 'report'], ['prompted', 'report', 'extra'])).toBe(2)
    expect(overlapScore(['prompted'], ['nothing', 'here'])).toBe(0)
  })
})

describe('queryCore', () => {
  it('filters by type', () => {
    const out = queryCore(inv([obj({ name: 'a', object_type: 'report' }), obj({ name: 'b', object_type: 'dashboard' })]), { type: 'dashboard' })
    expect(out.map((o) => o.name)).toEqual(['b'])
  })

  it('filters by feature tag membership', () => {
    const out = queryCore(inv([obj({ name: 'a', feature_tags: ['BCED-4819'] }), obj({ name: 'b', feature_tags: ['X-1'] })]), { feature: 'BCED-4819' })
    expect(out.map((o) => o.name)).toEqual(['a'])
  })

  it('ranks by keyword token overlap, deterministic tie-break by name', () => {
    const out = queryCore(inv([
      obj({ name: 'zeta prompted report', folder_path: 'f' }),
      obj({ name: 'alpha report', folder_path: 'f' }),
      obj({ name: 'prompted report alpha', folder_path: 'f' }),
    ]), { keywords: 'prompted report' })
    expect(out[0].name).toBe('prompted report alpha')
    expect(out[1].name).toBe('zeta prompted report')
    expect(out[2].name).toBe('alpha report')
  })

  it('respects limit (default 20)', () => {
    const many = Array.from({ length: 25 }, (_, i) => obj({ name: `n${String(i).padStart(2, '0')}` }))
    expect(queryCore(inv(many), {})).toHaveLength(20)
    expect(queryCore(inv(many), { limit: 3 })).toHaveLength(3)
  })

  it('with no keywords preserves input order', () => {
    const out = queryCore(inv([obj({ name: 'b' }), obj({ name: 'a' })]), {})
    expect(out.map((o) => o.name)).toEqual(['b', 'a'])
  })

  it('with requireKeywordMatch drops zero-overlap rows (no padding with non-matches)', () => {
    const out = queryCore(inv([
      obj({ name: 'prompted report', folder_path: 'f' }),
      obj({ name: 'totally unrelated thing', folder_path: 'g' }),
    ]), { keywords: 'prompted', requireKeywordMatch: true })
    expect(out.map((o) => o.name)).toEqual(['prompted report'])
  })

  it('requireKeywordMatch is a no-op when no keywords are given (returns all up to limit)', () => {
    const out = queryCore(inv([obj({ name: 'a' }), obj({ name: 'b' })]), { requireKeywordMatch: true })
    expect(out.map((o) => o.name)).toEqual(['a', 'b'])
  })

  it('does not mutate the inventory', () => {
    const i = inv([obj({ name: 'a' })])
    const snap = JSON.stringify(i)
    queryCore(i, { keywords: 'a' })
    expect(JSON.stringify(i)).toBe(snap)
  })
})
