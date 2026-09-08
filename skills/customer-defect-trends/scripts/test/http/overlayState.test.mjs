import { describe, expect, it } from 'vitest'
import {
  draftMissing,
  formFromItem,
  groupItemsByCustomer,
  hideRcaProposal,
  initialOverlayState,
  isRefreshPaused,
  withBlindRevealed,
  withGroupBy,
  withItem,
  withQueue,
} from '../../../static/overlay-state.mjs'

describe('draftMissing', () => {
  it('is true when draft is null and overlays are unlabeled', () => {
    expect(draftMissing({
      deliverySurface: [],
      capability: [],
      rcaClass: null,
      draft: null,
    })).toBe(true)
  })

  it('is false when a draft is present', () => {
    expect(draftMissing({
      deliverySurface: [],
      capability: [],
      rcaClass: null,
      draft: { deliverySurface: ['Library-Prompt'] },
    })).toBe(false)
  })

  it('is false when overlays are already labeled', () => {
    expect(draftMissing({
      deliverySurface: ['Library-Prompt'],
      capability: [],
      rcaClass: null,
      draft: null,
    })).toBe(false)
  })
})

describe('formFromItem', () => {
  it('prefills deliverySurface from a draft when the record overlay is unlabeled', () => {
    const form = formFromItem({
      deliverySurface: [],
      draft: { deliverySurface: ['Library-Report'] },
    })
    expect(form.deliverySurface).toBe('Library-Report')
  })

  it('fills every overlay field from a draft when the record is unlabeled', () => {
    const form = formFromItem({
      deliverySurface: [],
      capability: [],
      rcaClass: null,
      rcaGist: null,
      draft: {
        deliverySurface: ['Library-Prompt'],
        capability: ['export'],
        rcaClass: 'missed-test',
        rcaGist: 'Coverage missed the export filter.',
      },
    })
    expect(form.deliverySurface).toBe('Library-Prompt')
    expect(form.capability).toBe('export')
    expect(form.rcaClass).toBe('missed-test')
    expect(form.rcaGist).toBe('Coverage missed the export filter.')
  })

  it('keeps an accepted deliverySurface over a leftover draft', () => {
    const form = formFromItem({
      deliverySurface: ['Library-Prompt'],
      draft: { deliverySurface: ['Library-Report'] },
    })
    expect(form.deliverySurface).toBe('Library-Prompt')
  })

  it('keeps accepted capability and rca over a leftover draft', () => {
    const form = formFromItem({
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
      draft: {
        capability: ['search'],
        rcaClass: 'spec-gap',
        rcaGist: 'draft gist',
      },
    })
    expect(form.capability).toBe('export')
    expect(form.rcaClass).toBe('missed-test')
    expect(form.rcaGist).toBe('Coverage missed the export filter.')
  })
})

describe('overlay group-by state', () => {
  it('starts with groupBy on', () => {
    expect(initialOverlayState().groupBy).toBe(true)
  })

  it('withGroupBy returns a new state and does not mutate', () => {
    const state = initialOverlayState()
    const next = withGroupBy(state, false)
    expect(next.groupBy).toBe(false)
    expect(state.groupBy).toBe(true)
    expect(next).not.toBe(state)
  })

  it('groups multi-customer tickets under each name and empty customers as Unassigned', () => {
    const items = [
      { key: 'BCFR-A001', customers: ['Acme Fixture Co', 'Beta Fixture'] },
      { key: 'BCFR-Z001', customers: [] },
    ]
    const frozen = structuredClone(items)
    expect(groupItemsByCustomer(items)).toEqual([
      { customer: 'Acme Fixture Co', count: 1, items: [items[0]] },
      { customer: 'Beta Fixture', count: 1, items: [items[0]] },
      { customer: 'Unassigned', count: 1, items: [items[1]] },
    ])
    expect(items).toEqual(frozen)
  })
})

describe('overlay blind and refresh pin state', () => {
  it('hides the RCA proposal only while the selected item is still blind', () => {
    const item = { key: 'BCFR-B001', blind: true, draft: { rcaClass: 'missed-test' } }
    const selected = withItem(initialOverlayState(), item)
    expect(hideRcaProposal(selected)).toBe(true)
    const revealed = withBlindRevealed(selected, true)
    expect(hideRcaProposal(revealed)).toBe(false)
    expect(selected.blindRevealed).toBe(false)
  })

  it('resets blindRevealed when the selected key changes', () => {
    const first = withBlindRevealed(
      withItem(initialOverlayState(), { key: 'BCFR-B001', blind: true }),
      true,
    )
    const next = withItem(first, { key: 'BCFR-A001', blind: false })
    expect(next.blindRevealed).toBe(false)
  })

  it('copies refresh pin fields from the queue payload', () => {
    const next = withQueue(initialOverlayState(), {
      attention: [],
      rest: [],
      refreshStatus: 'awaiting_assessment',
      fullRefreshComplete: false,
    })
    expect(next.refreshStatus).toBe('awaiting_assessment')
    expect(next.fullRefreshComplete).toBe(false)
    expect(isRefreshPaused(next)).toBe(true)
    expect(isRefreshPaused(initialOverlayState())).toBe(false)
  })
})
