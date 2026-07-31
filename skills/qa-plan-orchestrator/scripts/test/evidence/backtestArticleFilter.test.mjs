import { describe, expect, it } from 'vitest'
import {
  buildLeakKeySet,
  articleLeaksBacktest,
  filterBacktestLeakedArticles,
} from '../../lib/evidence/backtestArticleFilter.mjs'

// A real XF article's shape, from knowledge/cross_functional/. `source_evidence`
// is the only place the mining defects are named on the 43 articles that
// already exist — there is no structured provenance field on them, which is
// why the scan reads the whole document rather than one key.
const article = (slug, body) => ({ slug, title: slug, type: 'cross_functional', tags: [], body, status: 'draft' })

const CLEAN = article('xf_dropdown_flips_when_no_space_below', `---
pattern_id: xf_dropdown_flips_when_no_space_below
source_evidence: [BCIN-7289 — the panel rendered off-screen]
---
## What this pattern is
Unrelated to the feature under test.`)

const MINED_FROM_THE_DEFECT = article('xf_subscription_default_recipient', `---
pattern_id: xf_subscription_default_recipient
source_feature: BCIN-8194
source_evidence: [BCIN-9138 — the default recipient was not restored on reopen]
---
## What this pattern is
The lesson a post-release defect taught.`)

const MINED_FROM_THE_FEATURE = article('xf_snapshot_delivery_parity', `---
pattern_id: xf_snapshot_delivery_parity
source_evidence: [BCIN-8194 / BCIN-9165 — snapshot delivery diverged across surfaces]
---
Body text.`)

describe('buildLeakKeySet', () => {
  it('covers the feature under test AND every key excluded by the cutoff', () => {
    const keys = buildLeakKeySet({ featureId: 'BCIN-8194', excludedKeys: ['BCIN-9138', 'DOC-832'] })
    expect([...keys].sort()).toEqual(['BCIN-8194', 'BCIN-9138', 'DOC-832'])
  })

  it('normalizes case so a lowercase mention in prose still matches', () => {
    expect(buildLeakKeySet({ featureId: 'bcin-8194', excludedKeys: [] }).has('BCIN-8194')).toBe(true)
  })
})

describe('articleLeaksBacktest', () => {
  const keys = buildLeakKeySet({ featureId: 'BCIN-8194', excludedKeys: ['BCIN-9138', 'BCIN-9165', 'DOC-832'] })

  it('rejects an article whose structured source_feature is the feature under test', () => {
    const verdict = articleLeaksBacktest(MINED_FROM_THE_DEFECT, keys)
    expect(verdict.leaks).toBe(true)
    expect(verdict.matchedKeys).toContain('BCIN-8194')
  })

  it('rejects an article that only names an excluded key in free-text source_evidence', () => {
    // The 43 articles already on disk carry no structured provenance. If the
    // scan only read source_feature, this whole change would do nothing for
    // the corpus that exists today, which is the corpus this backtest reads.
    expect(articleLeaksBacktest(MINED_FROM_THE_FEATURE, keys).matchedKeys).toEqual(
      expect.arrayContaining(['BCIN-8194', 'BCIN-9165'])
    )
  })

  it('keeps an article mined from an unrelated feature', () => {
    expect(articleLeaksBacktest(CLEAN, keys).leaks).toBe(false)
  })

  it('does not match a key that is merely a prefix of a longer key', () => {
    const other = article('xf_other', 'source_evidence: [BCIN-81940 — a different issue entirely]')
    expect(articleLeaksBacktest(other, keys).leaks).toBe(false)
  })

  it('matches on a word boundary, not a bare substring, in running prose', () => {
    const inProse = article('xf_prose', 'This pattern was learned from BCIN-9138, filed after release.')
    expect(articleLeaksBacktest(inProse, keys).leaks).toBe(true)
  })
})

describe('filterBacktestLeakedArticles', () => {
  const articles = [CLEAN, MINED_FROM_THE_DEFECT, MINED_FROM_THE_FEATURE]

  it('is an exact pass-through when the run is not a backtest', () => {
    const result = filterBacktestLeakedArticles(articles, new Set())
    expect(result.articles).toBe(articles)
    expect(result.dropped).toEqual([])
  })

  it('drops the leaking articles and REPORTS each one with the key that matched', () => {
    const keys = buildLeakKeySet({ featureId: 'BCIN-8194', excludedKeys: ['BCIN-9138', 'BCIN-9165'] })
    const result = filterBacktestLeakedArticles(articles, keys)
    expect(result.articles.map((a) => a.slug)).toEqual(['xf_dropdown_flips_when_no_space_below'])
    // Dropping articles silently would leave a backtest that scored well
    // because the reservoir was quietly thinner, with nothing on the record
    // saying which lessons were withheld.
    expect(result.dropped).toHaveLength(2)
    expect(result.dropped[0]).toMatchObject({ slug: 'xf_subscription_default_recipient' })
    expect(result.dropped[0].matchedKeys).toContain('BCIN-8194')
  })

  it('tolerates an article with no body rather than throwing mid-retrieval', () => {
    const keys = buildLeakKeySet({ featureId: 'BCIN-8194', excludedKeys: [] })
    expect(() => filterBacktestLeakedArticles([{ slug: 'x' }, null], keys)).not.toThrow()
  })
})
