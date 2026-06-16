import { describe, it, expect } from 'vitest'
import {
  selectDraftEntries,
  selectPromotionTarget,
  planPromotions,
} from '../lib/promoteCandidateSelector.mjs'

const entry = (over = {}) => ({ slug: 's', title: 'T', type: 'operational', tags: [], status: 'draft', ...over })

describe('selectDraftEntries', () => {
  it('returns only draft-status entries', () => {
    const entries = [entry({ slug: 'a', status: 'draft' }), entry({ slug: 'b', status: 'reviewed' }), entry({ slug: 'c', status: 'deprecated' })]
    expect(selectDraftEntries(entries).map(e => e.slug)).toEqual(['a'])
  })
  it('tolerates null/empty input', () => {
    expect(selectDraftEntries()).toEqual([])
    expect(selectDraftEntries(null)).toEqual([])
  })

  it('never selects cross_functional drafts (XF reservoir is consumed as draft by design)', () => {
    const entries = [
      entry({ slug: 'op', type: 'operational', status: 'draft' }),
      entry({ slug: 'xf', type: 'cross_functional', status: 'draft' }),
    ]
    expect(selectDraftEntries(entries).map(e => e.slug)).toEqual(['op'])
  })
})

describe('selectPromotionTarget', () => {
  it('picks the reviewed same-type article with the most shared tags', () => {
    const draft = entry({ slug: 'd', type: 'operational', tags: ['grid', 'sort', 'locale'] })
    const entries = [
      draft,
      entry({ slug: 'r1', status: 'reviewed', type: 'operational', tags: ['grid'] }),
      entry({ slug: 'r2', status: 'reviewed', type: 'operational', tags: ['grid', 'sort'] }),
      entry({ slug: 'r3', status: 'reviewed', type: 'domain', tags: ['grid', 'sort', 'locale'] }),
    ]
    expect(selectPromotionTarget(draft, entries)?.slug).toBe('r2')
  })

  it('requires at least one shared tag (returns null otherwise)', () => {
    const draft = entry({ slug: 'd', tags: ['alpha'] })
    const entries = [draft, entry({ slug: 'r', status: 'reviewed', tags: ['beta'] })]
    expect(selectPromotionTarget(draft, entries)).toBeNull()
  })

  it('never targets drafts, deprecated, the same slug, or a different type', () => {
    const draft = entry({ slug: 'd', type: 'operational', tags: ['x'] })
    const entries = [
      draft,
      entry({ slug: 'other-draft', status: 'draft', tags: ['x'] }),
      entry({ slug: 'dep', status: 'deprecated', tags: ['x'] }),
      entry({ slug: 'wrong-type', status: 'reviewed', type: 'domain', tags: ['x'] }),
      entry({ slug: 'd', status: 'reviewed', tags: ['x'] }), // same slug
    ]
    expect(selectPromotionTarget(draft, entries)).toBeNull()
  })

  it('is case-insensitive on tag matching', () => {
    const draft = entry({ slug: 'd', tags: ['Grid'] })
    const entries = [draft, entry({ slug: 'r', status: 'reviewed', tags: ['grid'] })]
    expect(selectPromotionTarget(draft, entries)?.slug).toBe('r')
  })
})

describe('planPromotions', () => {
  it('pairs each draft with its target (null when novel)', () => {
    const entries = [
      entry({ slug: 'd1', tags: ['grid'] }),
      entry({ slug: 'd2', tags: ['novel'] }),
      entry({ slug: 'r1', status: 'reviewed', tags: ['grid'] }),
    ]
    const plan = planPromotions(entries)
    expect(plan).toHaveLength(2)
    expect(plan.find(p => p.draft.slug === 'd1').target.slug).toBe('r1')
    expect(plan.find(p => p.draft.slug === 'd2').target).toBeNull()
  })
})
