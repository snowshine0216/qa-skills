import { describe, it, expect } from 'vitest'
import {
  selectDraftEntries,
  selectPromotionTarget,
  planPromotions,
} from '../../lib/promote/promoteCandidateSelector.mjs'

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

  // Item 3.6 (ADR 0025 incident note): promote's draft classification is the first
  // gate — a capability-matrix-tagged draft (the hand-curated trust boundary itself)
  // must never be treated as promotable, so it can never be fused into a target nor
  // flipped to reviewed in place.
  it('never selects a capability-matrix-tagged draft, even though it is domain type and status draft', () => {
    const entries = [
      entry({ slug: 'op', type: 'domain', status: 'draft', tags: ['grid'] }),
      entry({ slug: 'capability-matrix-advanced-sort', type: 'domain', status: 'draft', tags: ['capability-matrix', 'advanced-sort'] }),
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

  it('requires at least two shared tags and title Jaccard >= 0.4 (returns null otherwise)', () => {
    const draft = entry({ slug: 'd', title: 'Status banner schedule behavior', tags: ['alpha'] })
    const entries = [draft, entry({ slug: 'r', status: 'reviewed', title: 'Status banner schedule behavior', tags: ['alpha'] })]
    expect(selectPromotionTarget(draft, entries)).toBeNull()
  })

  it('returns null when two tags overlap but title Jaccard is below 0.4', () => {
    const draft = entry({ slug: 'd', title: 'Alpha bravo charlie', tags: ['banner', 'schedule'] })
    const entries = [draft, entry({ slug: 'r', status: 'reviewed', title: 'Zulu yankee xray', tags: ['banner', 'schedule'] })]
    expect(selectPromotionTarget(draft, entries)).toBeNull()
  })

  it('never targets drafts, deprecated, the same slug, or a different type', () => {
    const draft = entry({ slug: 'd', type: 'operational', tags: ['x', 'y'] })
    const entries = [
      draft,
      entry({ slug: 'other-draft', status: 'draft', tags: ['x', 'y'] }),
      entry({ slug: 'dep', status: 'deprecated', tags: ['x', 'y'] }),
      entry({ slug: 'wrong-type', status: 'reviewed', type: 'domain', tags: ['x', 'y'] }),
      entry({ slug: 'd', status: 'reviewed', tags: ['x', 'y'] }), // same slug
    ]
    expect(selectPromotionTarget(draft, entries)).toBeNull()
  })

  it('is case-insensitive on tag matching', () => {
    const draft = entry({ slug: 'd', tags: ['Grid', 'Sort'] })
    const entries = [draft, entry({ slug: 'r', status: 'reviewed', tags: ['grid', 'sort'] })]
    expect(selectPromotionTarget(draft, entries)?.slug).toBe('r')
  })

  // Item 3.6 (ADR 0025 incident note): a reviewed capability-matrix article sharing
  // tags with a draft must never be chosen as the fold-into target — this is the
  // exact "target" role the incident abused (draft merged INTO the capability
  // article's slug, which was then flipped to reviewed).
  it('never selects a capability-matrix-tagged entry as a promotion target, even when reviewed with the most shared tags', () => {
    const draft = entry({ slug: 'd', type: 'domain', tags: ['advanced-sort', 'report'] })
    const entries = [
      draft,
      entry({ slug: 'capability-matrix-advanced-sort', status: 'reviewed', type: 'domain', tags: ['capability-matrix', 'advanced-sort', 'report'] }),
      entry({ slug: 'ordinary', status: 'reviewed', type: 'domain', tags: ['advanced-sort', 'report'] }),
    ]
    expect(selectPromotionTarget(draft, entries)?.slug).toBe('ordinary')
  })

  it('does not fuse a BCIN-9122 draft into a BCIN-8194 reviewed article even with overlapping tags', () => {
    const draft = entry({
      slug: 'library-save-report-as-sql-view-BCIN-9122',
      title: 'Library save report as SQL view',
      tags: ['library', 'report', 'authoring', 'save'],
      source: 'qa-plan-orchestrator/BCIN-9122',
    })
    const reviewed = entry({
      slug: 'snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194',
      title: 'Snapshot subscription email delivery facade and QA plan validator gates',
      status: 'reviewed',
      tags: ['library', 'report', 'authoring', 'consumption'],
      source: 'qa-plan-orchestrator/BCIN-8194',
    })
    expect(selectPromotionTarget(draft, [draft, reviewed])).toBeNull()
  })

  it('does not fuse generic-only overlap across different issue keys', () => {
    const draft = entry({
      slug: 'library-report-save-BCIN-9122',
      title: 'Library report save behavior',
      tags: ['library', 'report', 'authoring', 'consumption', 'regression', 'environment', 'security', 'i18n', 'api', 'save'],
      source: 'qa/BCIN-9122',
    })
    const reviewed = entry({
      slug: 'library-report-authoring-BCIN-8194',
      title: 'Library report save patterns',
      status: 'reviewed',
      tags: ['library', 'report', 'authoring', 'consumption', 'regression', 'environment', 'security', 'i18n', 'api', 'save'],
      source: 'qa/BCIN-8194',
    })
    expect(selectPromotionTarget(draft, [draft, reviewed])).toBeNull()
  })

  it('still fuses same-feature-key articles that meet tag+title pairing', () => {
    const draft = entry({
      slug: 'status-banner-schedule-BCIN-2681',
      title: 'Status banner schedule behavior',
      tags: ['banner', 'schedule', 'i18n'],
      source: 'qa-browser-test/BCIN-2681',
    })
    const reviewed = entry({
      slug: 'status-banner-schedule-patterns-BCIN-2681',
      title: 'Status banner schedule patterns',
      status: 'reviewed',
      tags: ['banner', 'schedule'],
      source: 'qa-plan-orchestrator/BCIN-2681',
    })
    expect(selectPromotionTarget(draft, [draft, reviewed])?.slug).toBe(reviewed.slug)
  })

  it('reads the issue key from source when the slug has none', () => {
    const draft = entry({
      slug: 'library-save-report-as-sql-view',
      title: 'Library save report as SQL view',
      tags: ['library', 'report', 'save'],
      source: 'qa-plan-orchestrator/BCIN-9122',
    })
    const reviewed = entry({
      slug: 'snapshot-subscription-email-delivery',
      title: 'Snapshot subscription email delivery',
      status: 'reviewed',
      tags: ['library', 'report', 'save'],
      source: 'qa-plan-orchestrator/BCIN-8194',
    })
    expect(selectPromotionTarget(draft, [draft, reviewed])).toBeNull()
  })
})

describe('planPromotions', () => {
  it('pairs each draft with its target (null when novel)', () => {
    const entries = [
      entry({ slug: 'd1', tags: ['grid', 'sort'] }),
      entry({ slug: 'd2', tags: ['novel'] }),
      entry({ slug: 'r1', status: 'reviewed', tags: ['grid', 'sort'] }),
    ]
    const plan = planPromotions(entries)
    expect(plan).toHaveLength(2)
    expect(plan.find(p => p.draft.slug === 'd1').target.slug).toBe('r1')
    expect(plan.find(p => p.draft.slug === 'd2').target).toBeNull()
  })

  it('still novel-flips a cross-key draft (target null) rather than dropping it', () => {
    const entries = [
      entry({
        slug: 'library-save-report-as-sql-view-BCIN-9122',
        title: 'Library save report as SQL view',
        tags: ['library', 'report', 'save'],
        source: 'qa/BCIN-9122',
      }),
      entry({
        slug: 'snapshot-subscription-email-delivery-BCIN-8194',
        title: 'Snapshot subscription email delivery',
        status: 'reviewed',
        tags: ['library', 'report', 'save'],
        source: 'qa/BCIN-8194',
      }),
    ]
    const plan = planPromotions(entries)
    expect(plan).toHaveLength(1)
    expect(plan[0].draft.slug).toBe('library-save-report-as-sql-view-BCIN-9122')
    expect(plan[0].target).toBeNull()
  })
})
