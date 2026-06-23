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

  it('splits camelCase so a concatenated name is keyword-searchable', () => {
    expect(tokenize('mdxReport')).toEqual(['mdx', 'report'])
    expect(tokenize('mdxTestDashboard')).toEqual(['mdx', 'test', 'dashboard'])
  })

  it('splits an acronym run from a following word', () => {
    expect(tokenize('MDXReport')).toEqual(['mdx', 'report'])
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
    // 'note' is used instead of 'report' so the keywords carry no object_type word —
    // this test isolates pure overlap ranking from the type-narrowing behavior below.
    const out = queryCore(inv([
      obj({ name: 'zeta prompted note', folder_path: 'f' }),
      obj({ name: 'alpha note', folder_path: 'f' }),
      obj({ name: 'prompted note alpha', folder_path: 'f' }),
    ]), { keywords: 'prompted note' })
    expect(out[0].name).toBe('prompted note alpha')
    expect(out[1].name).toBe('zeta prompted note')
    expect(out[2].name).toBe('alpha note')
  })

  it('treats a keyword that names a known type as a hard type filter (mdx report)', () => {
    const out = queryCore(inv([
      obj({ name: 'mdxReport', object_type: 'report', capabilities: ['mdx'] }),
      obj({ name: 'mdxTestDashboard', object_type: 'dashboard', capabilities: ['mdx'] }),
      obj({ name: 'plainReport', object_type: 'report', capabilities: [] }),
    ]), { keywords: 'mdx report' })
    // 'report' narrows to reports (excludes the mdx dashboard); 'mdx' then keeps only the
    // capability match (excludes the plain report). Exactly the mdx reports remain.
    expect(out.map((o) => o.name)).toEqual(['mdxReport'])
  })

  it('ranks a capability match above a name-only non-match', () => {
    const out = queryCore(inv([
      obj({ name: 'plain-grid', folder_path: 'f', capabilities: [] }),
      obj({ name: 'sales-figures', folder_path: 'f', capabilities: ['mdx'] }),
    ]), { keywords: 'mdx' })
    expect(out[0].name).toBe('sales-figures')
  })

  it('ranks an object_type match above a row lacking that type (mdx report)', () => {
    // names/folder carry no 'report' token — only object_type does, so this isolates
    // the type signal: 'beta' is mdx AND report (score 2), 'alpha' is mdx only (score 1).
    const out = queryCore(inv([
      obj({ name: 'alpha', folder_path: 'f', object_type: 'dashboard', capabilities: ['mdx'] }),
      obj({ name: 'beta', folder_path: 'f', object_type: 'report', capabilities: ['mdx'] }),
    ]), { keywords: 'mdx report' })
    expect(out[0].name).toBe('beta')
  })

  it('drops zero-overlap rows when keywords are given (no filler to limit)', () => {
    const out = queryCore(inv([
      obj({ name: 'mdxReport', capabilities: ['mdx'] }),
      obj({ name: 'unrelated-one' }),
      obj({ name: 'unrelated-two' }),
    ]), { keywords: 'mdx', limit: 10 })
    expect(out.map((o) => o.name)).toEqual(['mdxReport'])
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
