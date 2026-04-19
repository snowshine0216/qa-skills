import { describe, it, expect } from 'vitest'
import { findMergeTarget } from '../lib/mergeDetector.mjs'

const entry = (overrides) => ({
  slug: 'alpha', title: 'Alpha', tags: [], type: 'operational',
  source: null, ...overrides,
})

describe('findMergeTarget', () => {
  it('returns null on an empty catalog', () => {
    const res = findMergeTarget({ catalogEntries: [], newFrontmatter: { title: 'X', tags: [], source: 'a/B-1' } })
    expect(res).toBeNull()
  })

  it('same-source wins even when another entry has higher tag overlap', () => {
    const catalog = [
      entry({ slug: 'same', source: 'qa-browser-test/BCIN-2681', title: 'Schedule banner', tags: ['banner'] }),
      entry({ slug: 'overlap', source: 'qa-plan-orchestrator/BCIN-2681', title: 'Schedule banner locale timezone patterns', tags: ['banner', 'i18n', 'schedule'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Schedule banner locale timezone', tags: ['banner', 'i18n', 'schedule'], source: 'qa-browser-test/BCIN-2681' },
    })
    expect(res).not.toBeNull()
    expect(res.target.slug).toBe('same')
    expect(res.reason).toBe('same-source')
  })

  it('matches on tag+title overlap when sharedTags >= 2 and titleJaccard >= 0.4', () => {
    const catalog = [
      entry({ slug: 'x', source: 'qa-a/RUN-1', title: 'Status banner schedule behavior', tags: ['banner', 'schedule', 'i18n'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Status banner schedule patterns', tags: ['banner', 'schedule'], source: 'qa-b/RUN-2' },
    })
    expect(res).not.toBeNull()
    expect(res.reason).toBe('tag-title-overlap')
  })

  it('returns null when shared tags < 2', () => {
    const catalog = [
      entry({ slug: 'x', source: 'qa-a/RUN-1', title: 'Status banner schedule behavior', tags: ['banner'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Status banner schedule behavior', tags: ['banner'], source: 'qa-b/RUN-2' },
    })
    expect(res).toBeNull()
  })

  it('returns null when titleJaccard < 0.4', () => {
    const catalog = [
      entry({ slug: 'x', source: 'qa-a/RUN-1', title: 'Alpha bravo charlie', tags: ['banner', 'schedule'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Zulu yankee xray', tags: ['banner', 'schedule'], source: 'qa-b/RUN-2' },
    })
    expect(res).toBeNull()
  })

  it('among multiple overlap candidates, picks the highest score (sharedTags + titleJaccard)', () => {
    const catalog = [
      entry({ slug: 'low', source: 'qa-a/RUN-1', title: 'Status banner schedule', tags: ['banner', 'schedule'] }),
      entry({ slug: 'high', source: 'qa-b/RUN-2', title: 'Status banner schedule locale', tags: ['banner', 'schedule', 'i18n'] }),
    ]
    const res = findMergeTarget({
      catalogEntries: catalog,
      newFrontmatter: { title: 'Status banner schedule locale', tags: ['banner', 'schedule', 'i18n'], source: 'qa-c/RUN-3' },
    })
    expect(res.target.slug).toBe('high')
  })
})
