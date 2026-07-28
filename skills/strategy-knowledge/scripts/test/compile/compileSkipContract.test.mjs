import { describe, expect, it } from 'vitest'
import {
  COMPILE_OUTCOMES,
  decideCompile,
  digestRawContent,
  selectArticleForRun,
} from '../../lib/compile/compileSkipContract.mjs'

const entry = (over = {}) => ({
  slug: 'snapshot-subscription-BCIN-8194',
  body_path: 'operational/snapshot-subscription-BCIN-8194.md',
  source: 'qa-plan-orchestrator/BCIN-8194',
  updated_at: '2026-07-21T00:00:00.000Z',
  ...over,
})

describe('digestRawContent', () => {
  it('is stable across file ordering', () => {
    const a = digestRawContent([{ name: 'b.md', content: 'two' }, { name: 'a.md', content: 'one' }])
    const b = digestRawContent([{ name: 'a.md', content: 'one' }, { name: 'b.md', content: 'two' }])
    expect(a).toBe(b)
  })

  it('changes when any content changes', () => {
    const before = digestRawContent([{ name: 'a.md', content: 'one' }])
    const after = digestRawContent([{ name: 'a.md', content: 'one!' }])
    expect(after).not.toBe(before)
  })

  it('changes when a file is added', () => {
    const before = digestRawContent([{ name: 'a.md', content: 'one' }])
    const after = digestRawContent([{ name: 'a.md', content: 'one' }, { name: 'b.md', content: 'two' }])
    expect(after).not.toBe(before)
  })

  it('distinguishes a rename from identical content', () => {
    const a = digestRawContent([{ name: 'a.md', content: 'x' }])
    const b = digestRawContent([{ name: 'b.md', content: 'x' }])
    expect(a).not.toBe(b)
  })
})

describe('selectArticleForRun', () => {
  it('matches on the exact source/runKey pair', () => {
    const found = selectArticleForRun([entry()], 'qa-plan-orchestrator', 'BCIN-8194')
    expect(found?.slug).toBe('snapshot-subscription-BCIN-8194')
  })

  it('does not match a different feature that merely mentions the key', () => {
    const other = entry({ source: 'qa-plan-orchestrator/BCIN-81940', slug: 'other' })
    expect(selectArticleForRun([other], 'qa-plan-orchestrator', 'BCIN-8194')).toBeNull()
  })

  it('does not match the same key from a different source skill', () => {
    const other = entry({ source: 'qa-browser-test/BCIN-8194' })
    expect(selectArticleForRun([other], 'qa-plan-orchestrator', 'BCIN-8194')).toBeNull()
  })

  it('returns the most recently updated entry when several cover one run', () => {
    const older = entry({ slug: 'older', updated_at: '2026-07-01T00:00:00.000Z' })
    const newer = entry({ slug: 'newer', updated_at: '2026-07-21T00:00:00.000Z' })
    expect(selectArticleForRun([newer, older], 'qa-plan-orchestrator', 'BCIN-8194').slug).toBe('newer')
    expect(selectArticleForRun([older, newer], 'qa-plan-orchestrator', 'BCIN-8194').slug).toBe('newer')
  })

  it('tolerates a catalog with malformed rows', () => {
    expect(selectArticleForRun([null, {}, 'x', entry()], 'qa-plan-orchestrator', 'BCIN-8194')?.slug)
      .toBe('snapshot-subscription-BCIN-8194')
  })
})

describe('decideCompile', () => {
  const base = {
    catalogEntries: [entry()],
    source: 'qa-plan-orchestrator',
    runKey: 'BCIN-8194',
    rawDigest: 'digest-1',
    stamp: { raw_digest: 'digest-1', article_slug: 'snapshot-subscription-BCIN-8194' },
    force: false,
  }

  it('skips when an article covers the run and the raw content is unchanged', () => {
    const decision = decideCompile(base)
    expect(decision.compile).toBe(false)
    expect(decision.code).toBe(COMPILE_OUTCOMES.ALREADY_CURRENT)
    expect(decision.reason).toContain('snapshot-subscription-BCIN-8194')
    expect(decision.articlePath).toBe('operational/snapshot-subscription-BCIN-8194.md')
  })

  it('compiles when the raw content changed since the article was written', () => {
    const decision = decideCompile({ ...base, rawDigest: 'digest-2' })
    expect(decision.compile).toBe(true)
    expect(decision.code).toBe(COMPILE_OUTCOMES.RAW_CHANGED)
  })

  it('compiles when no article covers the run yet', () => {
    const decision = decideCompile({ ...base, catalogEntries: [], stamp: null })
    expect(decision.compile).toBe(true)
    expect(decision.code).toBe(COMPILE_OUTCOMES.NO_ARTICLE)
  })

  it('compiles when an article exists but nothing records what produced it', () => {
    const decision = decideCompile({ ...base, stamp: null })
    expect(decision.compile).toBe(true)
    expect(decision.code).toBe(COMPILE_OUTCOMES.NO_STAMP)
  })

  it('compiles when the stamp belongs to an article that is no longer in the catalog', () => {
    const decision = decideCompile({ ...base, stamp: { ...base.stamp, article_slug: 'deleted-slug' } })
    expect(decision.compile).toBe(true)
    expect(decision.code).toBe(COMPILE_OUTCOMES.STAMP_MISMATCH)
  })

  it('compiles unconditionally under force, even when it would otherwise skip', () => {
    const decision = decideCompile({ ...base, force: true })
    expect(decision.compile).toBe(true)
    expect(decision.code).toBe(COMPILE_OUTCOMES.FORCED)
  })

  it('always carries a reason that leads with its outcome code', () => {
    const cases = [
      base,
      { ...base, rawDigest: 'digest-2' },
      { ...base, catalogEntries: [], stamp: null },
      { ...base, stamp: null },
      { ...base, force: true },
    ]
    for (const input of cases) {
      const { code, reason } = decideCompile(input)
      expect(reason.startsWith(`${code}:`)).toBe(true)
    }
  })
})
