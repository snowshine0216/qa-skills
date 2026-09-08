import { describe, expect, it } from 'vitest'
import { twoByTwo, twoFactorInteraction } from '../../lib/analytics/contrasts.mjs'
import { freezeContrastRows, goldenTwoByTwoRows } from './fixtures/contrasts.mjs'

const CAUSAL_WORDS = /caused|causal|driver-ranked/i

const groupKeys = ['00', '01', '10', '11']

const countFields = (groups) => groupKeys.flatMap((key) => [groups[key].events, groups[key].nonEvents])

describe('twoByTwo QNT-11', () => {
  it('QNT-11 golden 6/20 vs 4/80 yields p1=0.3 p0=0.05 riskDifference=25 riskRatio=6 without causal wording', () => {
    const rows = goldenTwoByTwoRows()
    expect(rows.filter((row) => row.factor === true)).toHaveLength(20)
    expect(rows.filter((row) => row.factor === true && row.outcome === true)).toHaveLength(6)
    expect(rows.filter((row) => row.factor === false)).toHaveLength(80)
    expect(rows.filter((row) => row.factor === false && row.outcome === true)).toHaveLength(4)
    const before = JSON.stringify(rows)
    const result = twoByTwo({ rows })
    expect(result.n11).toBe(6)
    expect(result.n10).toBe(14)
    expect(result.n01).toBe(4)
    expect(result.n00).toBe(76)
    expect(result.p1).toBe(0.3)
    expect(result.p0).toBe(0.05)
    expect(result.riskDifference).toBe(25)
    expect(result.riskRatio).toBe(6)
    expect(result.status).toBe('computed')
    expect(result.reason).toBeNull()
    expect(JSON.stringify(result)).not.toMatch(CAUSAL_WORDS)
    expect(JSON.stringify(rows)).toBe(before)
  })

  it('QNT-11 zero-event reference (n01=0, n00>0 so p0=0) is not-estimable with riskRatio null not Infinity', () => {
    const rows = freezeContrastRows([
      { factor: true, outcome: true },
      { factor: true, outcome: true },
      { factor: true, outcome: false },
      { factor: false, outcome: false },
      { factor: false, outcome: false },
    ])
    const result = twoByTwo({ rows })
    expect(result.n11).toBe(2)
    expect(result.n10).toBe(1)
    expect(result.n01).toBe(0)
    expect(result.n00).toBe(2)
    expect(result.p1).toBe(2 / 3)
    expect(result.p0).toBe(0)
    expect(result.riskRatio).toBeNull()
    expect(result.riskRatio).not.toBe(Infinity)
    expect(result.status).toBe('not-estimable')
    expect(result.reason).toBe('zero-reference-events')
    expect(JSON.stringify(result)).not.toMatch(CAUSAL_WORDS)
  })
})

describe('twoFactorInteraction QNT-11', () => {
  it('QNT-11 two-factor retains four joint groups and eight counts', () => {
    const rows = freezeContrastRows([
      ...Array.from({ length: 2 }, () => ({ a: false, b: false, outcome: true })),
      ...Array.from({ length: 6 }, () => ({ a: false, b: false, outcome: false })),
      ...Array.from({ length: 8 }, () => ({ a: false, b: true, outcome: false })),
      ...Array.from({ length: 4 }, () => ({ a: true, b: false, outcome: true })),
      ...Array.from({ length: 4 }, () => ({ a: true, b: false, outcome: false })),
      ...Array.from({ length: 6 }, () => ({ a: true, b: true, outcome: true })),
      ...Array.from({ length: 2 }, () => ({ a: true, b: true, outcome: false })),
    ])
    const before = JSON.stringify(rows)
    const result = twoFactorInteraction({ rows })
    expect(Object.keys(result.groups).sort()).toEqual(groupKeys)
    expect(result.groups['00']).toEqual({ events: 2, nonEvents: 6, n: 8, p: 0.25 })
    expect(result.groups['01']).toEqual({ events: 0, nonEvents: 8, n: 8, p: 0 })
    expect(result.groups['10']).toEqual({ events: 4, nonEvents: 4, n: 8, p: 0.5 })
    expect(result.groups['11']).toEqual({ events: 6, nonEvents: 2, n: 8, p: 0.75 })
    expect(countFields(result.groups)).toEqual([2, 6, 0, 8, 4, 4, 6, 2])
    expect(result.additiveContrast).toBe(0.5)
    expect(result.status).toBe('computed')
    expect(result.reason).toBeNull()
    expect(JSON.stringify(result)).not.toMatch(CAUSAL_WORDS)
    expect(JSON.stringify(rows)).toBe(before)
  })
})

describe('empty-group contrasts QNT-11 INT-05', () => {
  it('INT-05 empty-group contrast withholds the rate, keeps the four/eight counts', () => {
    const twoByTwoRows = freezeContrastRows([
      { factor: true, outcome: true },
      { factor: true, outcome: false },
    ])
    const table = twoByTwo({ rows: twoByTwoRows })
    expect(table.n11).toBe(1)
    expect(table.n10).toBe(1)
    expect(table.n01).toBe(0)
    expect(table.n00).toBe(0)
    expect(table.p1).toBe(0.5)
    expect(table.p0).toBeNull()
    expect(table.riskDifference).toBeNull()
    expect(table.riskRatio).toBeNull()
    expect(table.status).toBe('not-estimable')
    expect(table.reason).toBe('empty-group')

    const interactionRows = freezeContrastRows([
      { a: false, b: false, outcome: true },
      { a: false, b: false, outcome: false },
      { a: false, b: true, outcome: false },
      { a: true, b: false, outcome: true },
    ])
    const interaction = twoFactorInteraction({ rows: interactionRows })
    expect(Object.keys(interaction.groups).sort()).toEqual(groupKeys)
    expect(interaction.groups['00']).toEqual({ events: 1, nonEvents: 1, n: 2, p: 0.5 })
    expect(interaction.groups['01']).toEqual({ events: 0, nonEvents: 1, n: 1, p: 0 })
    expect(interaction.groups['10']).toEqual({ events: 1, nonEvents: 0, n: 1, p: 1 })
    expect(interaction.groups['11']).toEqual({ events: 0, nonEvents: 0, n: 0, p: null })
    expect(countFields(interaction.groups)).toHaveLength(8)
    expect(interaction.additiveContrast).toBeNull()
    expect(interaction.status).toBe('not-estimable')
    expect(interaction.reason).toBe('empty-group')
    expect(JSON.stringify(table)).not.toMatch(CAUSAL_WORDS)
    expect(JSON.stringify(interaction)).not.toMatch(CAUSAL_WORDS)
  })

  it('QNT-11 empty group is not-estimable and keeps counts', () => {
    const rows = freezeContrastRows([
      { a: false, b: false, outcome: false },
      { a: false, b: true, outcome: true },
      { a: true, b: false, outcome: false },
    ])
    const result = twoFactorInteraction({ rows })
    expect(result.groups['00'].n).toBe(1)
    expect(result.groups['01'].n).toBe(1)
    expect(result.groups['10'].n).toBe(1)
    expect(result.groups['11']).toEqual({ events: 0, nonEvents: 0, n: 0, p: null })
    expect(countFields(result.groups)).toHaveLength(8)
    expect(result.additiveContrast).toBeNull()
    expect(result.status).toBe('not-estimable')
    expect(result.reason).toBe('empty-group')
  })
})
