import { describe, expect, it } from 'vitest'
import { describeTwoByTwo, describeTwoFactor } from '../../lib/analytics/findings.mjs'
import { freezeContrastRows, goldenTwoByTwoRows } from './fixtures/contrasts.mjs'

const CAUSAL_WORDS = /caused|causal|driver-ranked/i
const GROUP_KEYS = ['00', '01', '10', '11']
const FINDING_SCHEMA_VERSION = 'customer-defect-trends-driver-finding/v1'

const countFields = (groups) => GROUP_KEYS.flatMap((key) => [groups[key].events, groups[key].nonEvents])

const isFiniteInterval = (interval) =>
  interval != null
  && Number.isFinite(interval.lo)
  && Number.isFinite(interval.hi)
  && interval.lo < interval.hi

const twoFactorRows = () => freezeContrastRows([
  ...Array.from({ length: 2 }, () => ({ a: false, b: false, outcome: true })),
  ...Array.from({ length: 6 }, () => ({ a: false, b: false, outcome: false })),
  ...Array.from({ length: 8 }, () => ({ a: false, b: true, outcome: false })),
  ...Array.from({ length: 4 }, () => ({ a: true, b: false, outcome: true })),
  ...Array.from({ length: 4 }, () => ({ a: true, b: false, outcome: false })),
  ...Array.from({ length: 6 }, () => ({ a: true, b: true, outcome: true })),
  ...Array.from({ length: 2 }, () => ({ a: true, b: true, outcome: false })),
])

describe('QNT-11 sparse/zero-event contrasts show interval or not-estimable state; two-factor interaction retains four joint groups; no causal wording from association status', () => {
  it('goldenTwoByTwoRows table matches 6/14/4/76, p1=0.3, p0=0.05, RD=25, RR=6, claimKind association', () => {
    const rows = goldenTwoByTwoRows()
    const before = JSON.stringify(rows)
    const finding = describeTwoByTwo({ rows })
    expect(finding.schemaVersion).toBe(FINDING_SCHEMA_VERSION)
    expect(finding.claimKind).toBe('association')
    expect(finding.table.n11).toBe(6)
    expect(finding.table.n10).toBe(14)
    expect(finding.table.n01).toBe(4)
    expect(finding.table.n00).toBe(76)
    expect(finding.table.p1).toBe(0.3)
    expect(finding.table.p0).toBe(0.05)
    expect(finding.table.riskDifference).toBe(25)
    expect(finding.table.riskRatio).toBe(6)
    expect(finding.table.status).toBe('computed')
    expect(finding.nEligible).toBe(100)
    expect(JSON.stringify(finding)).not.toMatch(CAUSAL_WORDS)
    expect(JSON.stringify(rows)).toBe(before)
  })

  it('zero-reference (n01=0, n00>0) is not-estimable with riskRatio null not Infinity', () => {
    const rows = freezeContrastRows([
      { factor: true, outcome: true },
      { factor: true, outcome: true },
      { factor: true, outcome: false },
      { factor: false, outcome: false },
      { factor: false, outcome: false },
    ])
    const before = JSON.stringify(rows)
    const finding = describeTwoByTwo({ rows })
    expect(finding.table.n11).toBe(2)
    expect(finding.table.n10).toBe(1)
    expect(finding.table.n01).toBe(0)
    expect(finding.table.n00).toBe(2)
    expect(finding.table.status).toBe('not-estimable')
    expect(finding.table.reason).toBe('zero-reference-events')
    expect(finding.table.riskRatio).toBeNull()
    expect(finding.table.riskRatio).not.toBe(Infinity)
    expect(finding.claimKind).toBe('association')
    expect(JSON.stringify(finding)).not.toMatch(CAUSAL_WORDS)
    expect(JSON.stringify(rows)).toBe(before)
  })

  it('two-factor retains groups 00/01/10/11 and eight counts; additiveContrast still computed by twoFactorInteraction', () => {
    const rows = twoFactorRows()
    const before = JSON.stringify(rows)
    const finding = describeTwoFactor({ rows })
    expect(finding.claimKind).toBe('association')
    expect(Object.keys(finding.table.groups).sort()).toEqual(GROUP_KEYS)
    expect(finding.table.groups['00']).toEqual({ events: 2, nonEvents: 6, n: 8, p: 0.25 })
    expect(finding.table.groups['01']).toEqual({ events: 0, nonEvents: 8, n: 8, p: 0 })
    expect(finding.table.groups['10']).toEqual({ events: 4, nonEvents: 4, n: 8, p: 0.5 })
    expect(finding.table.groups['11']).toEqual({ events: 6, nonEvents: 2, n: 8, p: 0.75 })
    expect(countFields(finding.table.groups)).toEqual([2, 6, 0, 8, 4, 4, 6, 2])
    expect(finding.table.additiveContrast).toBe(0.5)
    expect(finding.table.status).toBe('computed')
    expect(JSON.stringify(finding)).not.toMatch(CAUSAL_WORDS)
    expect(JSON.stringify(rows)).toBe(before)
  })

  it('wilson interval for golden table has finite p1/p0 lo < hi and method wilson-score; default is none-exact-census', () => {
    const rows = goldenTwoByTwoRows()
    const before = JSON.stringify(rows)
    const withWilson = describeTwoByTwo({ rows, interval: 'wilson' })
    expect(withWilson.uncertainty.method).toBe('wilson-score')
    expect(isFiniteInterval(withWilson.uncertainty.p1)).toBe(true)
    expect(isFiniteInterval(withWilson.uncertainty.p0)).toBe(true)
    expect(isFiniteInterval(withWilson.uncertainty.riskDifference)).toBe(true)
    expect(isFiniteInterval(withWilson.uncertainty.riskRatio)).toBe(true)
    const census = describeTwoByTwo({ rows })
    expect(census.uncertainty.method).toBe('none-exact-census')
    expect(census.uncertainty.p1).toBeNull()
    expect(census.uncertainty.p0).toBeNull()
    expect(census.uncertainty.riskDifference).toBeNull()
    expect(census.uncertainty.riskRatio).toBeNull()
    const none = describeTwoByTwo({ rows, interval: 'none' })
    expect(none.uncertainty.method).toBe('none-exact-census')
    expect(none.uncertainty.p1).toBeNull()
    expect(JSON.stringify(rows)).toBe(before)
  })
})

describe('INT-05 Driver denominator or exposure unavailable: withhold unsupported rate/causal claims; retain descriptive findings', () => {
  it('empty-group twoByTwo keeps four counts, p0/RD/RR null, status not-estimable reason empty-group, claimKind association', () => {
    const rows = freezeContrastRows([
      { factor: true, outcome: true },
      { factor: true, outcome: false },
    ])
    const before = JSON.stringify(rows)
    const finding = describeTwoByTwo({ rows })
    expect(finding.table.n11).toBe(1)
    expect(finding.table.n10).toBe(1)
    expect(finding.table.n01).toBe(0)
    expect(finding.table.n00).toBe(0)
    expect(finding.table.p1).toBe(0.5)
    expect(finding.table.p0).toBeNull()
    expect(finding.table.riskDifference).toBeNull()
    expect(finding.table.riskRatio).toBeNull()
    expect(finding.table.status).toBe('not-estimable')
    expect(finding.table.reason).toBe('empty-group')
    expect(finding.claimKind).toBe('association')
    expect(JSON.stringify(finding)).not.toMatch(CAUSAL_WORDS)
    expect(JSON.stringify(rows)).toBe(before)
  })
})

describe('QNT-13 Large association with failed CDA counterfactual proof remains an association', () => {
  it('finding side keeps claimKind association when RR=6 (proof upgrade is slice 3)', () => {
    const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
    expect(finding.table.riskRatio).toBe(6)
    expect(finding.claimKind).toBe('association')
    expect(JSON.stringify(finding)).not.toMatch(CAUSAL_WORDS)
  })
})

describe('counterexamples and input isolation', () => {
  it('rows with ids a (factor true outcome false) and b (factor false outcome true) appear in the named arrays', () => {
    const rows = freezeContrastRows([
      { id: 'hit', factor: true, outcome: true },
      { id: 'a', factor: true, outcome: false },
      { factor: true, outcome: false },
      { id: 'b', factor: false, outcome: true },
      { factor: false, outcome: true },
      { id: 'neg', factor: false, outcome: false },
    ])
    const before = JSON.stringify(rows)
    const finding = describeTwoByTwo({ rows })
    expect(finding.counterexamples.factorPresentNoEscape).toEqual(['a'])
    expect(finding.counterexamples.factorAbsentEscape).toEqual(['b'])
    expect(JSON.stringify(rows)).toBe(before)
  })
})

describe('inference eligibility axis', () => {
  it('inference ineligibility preserves a computed descriptive table', () => {
    const rows = freezeContrastRows([
      { id: 'n11', factor: true, outcome: true },
      { id: 'n10', factor: true, outcome: false },
      { id: 'n01', factor: false, outcome: true },
      { id: 'n00', factor: false, outcome: false },
    ])
    const finding = describeTwoByTwo({ rows })
    expect(finding.table.status).toBe('computed')
    expect(finding.table.n11).toBe(1)
    expect(finding.table.n10).toBe(1)
    expect(finding.table.n01).toBe(1)
    expect(finding.table.n00).toBe(1)
    expect(finding.table.status).not.toBe('not-evaluable')
    expect(['computed', 'withheld', 'not-estimable', 'deferred', 'uncertified']).toContain(finding.table.status)
    expect(finding.comparison.uncertainty.eligibility).toEqual({
      status: 'not-evaluable',
      reason: 'inference-not-eligible',
    })
    expect(finding.uncertainty.eligibility).toEqual({
      status: 'not-evaluable',
      reason: 'inference-not-eligible',
    })
    expect(finding.uncertainty.method).toBe('none-exact-census')
    expect(finding.status).toBeUndefined()
  })
})
