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
    const out = queryCore(inv([
      obj({ name: 'zeta prompted note', folder_path: 'f' }),
      obj({ name: 'alpha note', folder_path: 'f' }),
      obj({ name: 'prompted note alpha', folder_path: 'f' }),
    ]), { keywords: 'prompted note' })
    expect(out[0].name).toBe('prompted note alpha')
    expect(out[1].name).toBe('zeta prompted note')
    expect(out[2].name).toBe('alpha note')
  })

  it('ranks but never excludes on a keyword that names a known type (mdx report)', () => {
    const out = queryCore(inv([
      obj({ name: 'mdxReport', object_type: 'report', capabilities: ['mdx'] }),
      obj({ name: 'mdxTestDashboard', object_type: 'dashboard', capabilities: ['mdx'] }),
      obj({ name: 'plainReport', object_type: 'report', capabilities: [] }),
    ]), { keywords: 'mdx report' })
    // 'mdx' and 'report' both match mdxReport's camelCase-split name (score 2), so it leads.
    // object_type is not scored (see searchableText), so 'report' does not itself match the
    // plain report's type — it scores 1 purely on its 'mdx' capability, same as the dashboard.
    // Neither is dropped: a free-text token is never strong enough evidence of intent to
    // exclude rows outright.
    expect(out.map((o) => o.name)).toEqual(['mdxReport', 'mdxTestDashboard', 'plainReport'])
  })

  it('narrows to a type only when the caller passes an explicit type', () => {
    // The explicit `type` param is the sole way to hard-narrow — the contract free-text
    // token inference used to usurp.
    const out = queryCore(inv([
      obj({ name: 'mdxReport', object_type: 'report', capabilities: ['mdx'] }),
      obj({ name: 'mdxTestDashboard', object_type: 'dashboard', capabilities: ['mdx'] }),
      obj({ name: 'plainReport', object_type: 'report', capabilities: [] }),
    ]), { type: 'report', keywords: 'mdx' })
    expect(out.map((o) => o.name)).toEqual(['mdxReport'])
  })

  it('does not let a type word buried in a compound fixture name drop the corpus (#347)', () => {
    // Plan-derived keywords come from fixture names like RPT_ValuePrompt, which tokenizes to
    // include 'prompt' — a real object_type. That token is incidental, not intent: it must not
    // filter away the reports the fixtures are meant to match. Previously returned [].
    const out = queryCore(inv([
      obj({ name: 'QA-ExprConst-Prompt-Report', object_type: 'report', capabilities: ['expression-constant-prompt'] }),
      obj({ name: 'mdxReport', object_type: 'report', capabilities: ['mdx'] }),
      obj({ name: 'stray prompt', object_type: 'prompt', capabilities: [] }),
    ]), { keywords: 'BCIN-8324\nRPT_ValuePrompt\nRPT_MDX' })
    expect(out.map((o) => o.name)).toContain('QA-ExprConst-Prompt-Report')
    expect(out.map((o) => o.name)).toContain('mdxReport')
  })

  it('ranks a capability match above a name-only non-match', () => {
    const out = queryCore(inv([
      obj({ name: 'plain-grid', folder_path: 'f', capabilities: [] }),
      obj({ name: 'sales-figures', folder_path: 'f', capabilities: ['mdx'] }),
    ]), { keywords: 'mdx' })
    expect(out[0].name).toBe('sales-figures')
  })

  it('does not admit a row on an object_type match alone', () => {
    // object_type is not part of the scored corpus. 'report' must not turn every report in the
    // env into a match: the unrelated widget has no term signal and stays out, so a generic
    // fixture word cannot crowd genuine matches out of the result limit.
    const out = queryCore(inv([
      obj({ name: 'BXU-Blank Report', object_type: 'report', folder_path: 'Shared Reports/bxu' }),
      obj({ name: 'Totally Unrelated Widget', object_type: 'report', folder_path: 'Shared Reports/Misc' }),
    ]), { keywords: 'BCED-9999\nBlank Report' })
    expect(out.map((o) => o.name)).toEqual(['BXU-Blank Report'])
  })

  it('scores a type-named token when it is real evidence in a capability', () => {
    // The flip side: 'prompt' naming a type must not make it worthless as a term. Here it is
    // the only link between the fixture and the capability that satisfies it.
    const out = queryCore(inv([
      obj({ name: 'QA-ExprConst-Report', object_type: 'report', folder_path: 'f', capabilities: ['expression-constant-prompt'] }),
      obj({ name: 'plain', object_type: 'report', folder_path: 'f', capabilities: [] }),
    ]), { keywords: 'RPT_ValuePrompt' })
    expect(out.map((o) => o.name)).toEqual(['QA-ExprConst-Report'])
  })

  it('drops zero-overlap rows when keywords are given (no filler to limit)', () => {
    const out = queryCore(inv([
      obj({ name: 'mdxReport', capabilities: ['mdx'] }),
      obj({ name: 'unrelated-one' }),
      obj({ name: 'unrelated-two' }),
    ]), { keywords: 'mdx', limit: 10 })
    expect(out.map((o) => o.name)).toEqual(['mdxReport'])
  })

  it('a keywords string with no tokens (pure punctuation) ranks nothing, drops nothing', () => {
    // Zero tokens is zero evidence, not zero evidence OF absence — it must not be treated as a
    // keyword search that overlap-filtered everything away. Distinguishing this from "keywords
    // given but no row scores" is exactly the discipline #347 was about: a query producing no
    // usable signal should degrade to the unfiltered/type-filtered set, not to [].
    const out = queryCore(inv([obj({ name: 'a' }), obj({ name: 'b' })]), { keywords: '---' })
    expect(out.map((o) => o.name)).toEqual(['a', 'b'])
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

  it('does not mutate the inventory', () => {
    const i = inv([obj({ name: 'a' })])
    const snap = JSON.stringify(i)
    queryCore(i, { keywords: 'a' })
    expect(JSON.stringify(i)).toBe(snap)
  })
})

describe('queryCore grid layout', () => {
  const withGrid = obj({ name: 'RPT_A', grid: { rows: [{ name: 'Age Groups', kind: 'custom-group' }], report_objects: [{ name: 'Call Center', kind: 'attribute' }] } })
  const plain = obj({ name: 'RPT_B' })

  it('ranks over grid unit names and kinds', () => {
    expect(queryCore(inv([plain, withGrid]), { keywords: 'age groups' }).map((o) => o.name)).toEqual(['RPT_A'])
    expect(queryCore(inv([plain, withGrid]), { keywords: 'custom group' }).map((o) => o.name)).toEqual(['RPT_A'])
  })

  it('narrows to objects with a unit of the kind on the grid (onGrid)', () => {
    expect(queryCore(inv([plain, withGrid]), { onGrid: 'custom-group' }).map((o) => o.name)).toEqual(['RPT_A'])
    expect(queryCore(inv([plain, withGrid]), { onGrid: 'attribute' })).toEqual([])
  })
})
