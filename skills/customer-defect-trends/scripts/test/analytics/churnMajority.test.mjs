import { describe, expect, it } from 'vitest'
import {
  churnFeaturesFromSidecar,
  featureLoc,
  measureMajorityChurn,
} from '../../lib/analytics/churnMajority.mjs'

const row = (key, loc) => (loc === undefined ? { key } : { key, loc })

const rowsOf = (captured, n, loc = 10) => [
  ...Array.from({ length: captured }, (_, i) => row(`C-${i + 1}`, loc)),
  ...Array.from({ length: n - captured }, (_, i) => row(`M-${i + 1}`)),
]

describe('measureMajorityChurn', () => {
  it('computes when 16/31 features have captured diffs (strict > 0.5)', () => {
    const measured = measureMajorityChurn(rowsOf(16, 31, 10))
    expect(measured).toEqual({ captured: 16, n: 31, majority: true, loc: 160 })
  })

  it('withholds when 15/31 features have captured diffs', () => {
    const measured = measureMajorityChurn(rowsOf(15, 31, 10))
    expect(measured).toEqual({ captured: 15, n: 31, majority: false, loc: 150 })
    expect(measured.loc).not.toBe(0)
  })

  it('sums only captured LOC and does not add missing keys as 0', () => {
    const rows = [
      row('FEAT-1', 100),
      row('FEAT-2'),
      row('FEAT-3', 23),
      row('FEAT-4', undefined),
      row('FEAT-5', null),
    ]
    const before = JSON.stringify(rows)
    const measured = measureMajorityChurn(rows)
    expect(measured.captured).toBe(2)
    expect(measured.n).toBe(5)
    expect(measured.majority).toBe(false)
    expect(measured.loc).toBe(123)
    expect(measured.loc).not.toBe(0)
    expect(JSON.stringify(rows)).toBe(before)
  })

  it('treats measured 0 as captured and missing loc as uncaptured', () => {
    const measured = measureMajorityChurn([
      row('FEAT-1', 0),
      row('FEAT-2'),
    ])
    expect(measured).toEqual({ captured: 1, n: 2, majority: false, loc: 0 })
  })

  it('returns majority false and loc 0 when n is 0', () => {
    expect(measureMajorityChurn([])).toEqual({
      captured: 0,
      n: 0,
      majority: false,
      loc: 0,
    })
    expect(measureMajorityChurn()).toEqual({
      captured: 0,
      n: 0,
      majority: false,
      loc: 0,
    })
  })
})

describe('featureLoc / churnFeaturesFromSidecar', () => {
  it('sums finite PR locs and treats empty harvest as uncaptured', () => {
    expect(featureLoc([
      { number: 1, loc: 10 },
      { number: 2 },
      { number: 3, loc: 5 },
    ])).toBe(15)
    expect(featureLoc([])).toBeNull()
    expect(featureLoc([{ number: 1 }])).toBeNull()
    expect(featureLoc([{ number: 1, loc: 0 }])).toBe(0)
  })

  it('maps sidecar features without adding missing PR loc as 0', () => {
    const sidecar = {
      release: '25.12',
      features: [
        { key: 'FEAT-1', prs: [{ number: 1, loc: 40 }, { number: 2, loc: 2 }] },
        { key: 'FEAT-2', prs: [] },
        { key: 'FEAT-3', prs: [{ number: 3 }] },
      ],
    }
    const before = JSON.stringify(sidecar)
    expect(churnFeaturesFromSidecar(sidecar)).toEqual([
      { key: 'FEAT-1', loc: 42 },
      { key: 'FEAT-2', loc: null },
      { key: 'FEAT-3', loc: null },
    ])
    expect(JSON.stringify(sidecar)).toBe(before)
  })
})
