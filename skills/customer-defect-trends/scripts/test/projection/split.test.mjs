import { describe, expect, it } from 'vitest'
import { matchesSplit, splitCounts } from '../../lib/projection/split.mjs'
import { trendsRecord } from './fixtures/record.mjs'

describe('matchesSplit', () => {
  it('returns true when split is omitted', () => {
    const record = trendsRecord()
    expect(matchesSplit(record, null)).toBe(true)
    expect(matchesSplit(record, undefined)).toBe(true)
  })

  it('matches only escalated true when kind is escalated and side is true', () => {
    const split = { kind: 'escalated', side: true }
    expect(matchesSplit(trendsRecord({ escalated: true }), split)).toBe(true)
    expect(matchesSplit(trendsRecord({ escalated: false }), split)).toBe(false)
  })

  it('matches only regression false when kind is regression and side is false', () => {
    const split = { kind: 'regression', side: false }
    expect(matchesSplit(trendsRecord({ regression: false }), split)).toBe(true)
    expect(matchesSplit(trendsRecord({ regression: true }), split)).toBe(false)
  })

  it('matches done true iff statusCategory is done', () => {
    const split = { kind: 'done', side: true }
    expect(matchesSplit(trendsRecord({ statusCategory: 'done' }), split)).toBe(true)
    expect(matchesSplit(trendsRecord({ statusCategory: 'new' }), split)).toBe(false)
    expect(matchesSplit(trendsRecord({ statusCategory: 'indeterminate' }), split)).toBe(false)
  })

  it('matches done false for new and indeterminate', () => {
    const split = { kind: 'done', side: false }
    expect(matchesSplit(trendsRecord({ statusCategory: 'done' }), split)).toBe(false)
    expect(matchesSplit(trendsRecord({ statusCategory: 'new' }), split)).toBe(true)
    expect(matchesSplit(trendsRecord({ statusCategory: 'indeterminate' }), split)).toBe(true)
  })
})

describe('splitCounts', () => {
  it('counts escalated and regression independently on the same frozen set', () => {
    const records = Object.freeze([
      Object.freeze(trendsRecord({ key: 'BCFR-T001', escalated: true, regression: true })),
      Object.freeze(trendsRecord({ key: 'BCFR-T002', escalated: true, regression: false })),
      Object.freeze(trendsRecord({ key: 'BCFR-T003', escalated: false, regression: false })),
      Object.freeze(trendsRecord({ key: 'BCFR-T004', escalated: false, regression: false })),
      Object.freeze(trendsRecord({ key: 'BCFR-T005', escalated: false, regression: false })),
    ])
    expect(splitCounts(records)).toEqual({
      escalated: { yes: 2, no: 3 },
      regression: { yes: 1, no: 4 },
      done: { yes: 5, no: 0 },
    })
    expect(records).toHaveLength(5)
  })

  it('counts done from statusCategory without changing escalated or regression', () => {
    const records = Object.freeze([
      Object.freeze(trendsRecord({
        key: 'BCFR-T001', statusCategory: 'done', escalated: true, regression: true,
      })),
      Object.freeze(trendsRecord({
        key: 'BCFR-T002', statusCategory: 'done', escalated: true, regression: false,
      })),
      Object.freeze(trendsRecord({
        key: 'BCFR-T003', statusCategory: 'done', escalated: false, regression: false,
      })),
      Object.freeze(trendsRecord({
        key: 'BCFR-T004',
        statusCategory: 'new',
        firstToDoneAt: null,
        escalated: false,
        regression: false,
      })),
      Object.freeze(trendsRecord({
        key: 'BCFR-T005',
        statusCategory: 'indeterminate',
        firstToDoneAt: null,
        escalated: false,
        regression: false,
      })),
    ])
    expect(splitCounts(records)).toEqual({
      escalated: { yes: 2, no: 3 },
      regression: { yes: 1, no: 4 },
      done: { yes: 3, no: 2 },
    })
  })
})
