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
    })
    expect(records).toHaveLength(5)
  })
})
