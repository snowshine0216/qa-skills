// delivery.loop-backs (SPEC-feature-delivery §5): moves from validation back to In Progress or To Do,
// per feature and in total. Pure.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../../lib/metrics/compute.mjs'
import { RECEIPTS, ROWS } from './deliveryFixtures.mjs'

const run = (options = {}) => computeOne('delivery.loop-backs', ROWS, { receipts: RECEIPTS, release: '26.12', includeUnits: true, ...options })

describe('delivery.loop-backs (26.12)', () => {
  const r = run()

  it('count = total loop-backs; k = features with one or more; n = features with readable transitions', () => {
    expect(r).toMatchObject({ metricId: 'delivery.loop-backs', kind: 'count', state: 'ok', count: 2, k: 2, n: 8, pending: 0, release: '26.12' })
  })

  it('units: a feature that looped back is a hit, with its count in the reason; unreadable transitions are left out', () => {
    const hit = r.units.filter((u) => u.hit).map((u) => [u.row.facts.key, u.reason.text])
    expect(hit).toEqual([
      ['BCIN-6386', '1 move back: Validation In Progress → In Progress 2026-11-19'],
      ['BCIN-7004', '1 move back: Ready For Validation → In Progress 2026-10-04'],
    ])
    expect(r.units.find((u) => u.row.facts.key === 'BCIN-7001')).toMatchObject({ hit: false, reason: { code: 'none', text: 'no move back from validation' } })
    expect(r.leftOut.map((u) => [u.row.facts.key, u.reason.text])).toEqual([['BCIN-7007', 'transitions unreadable (CHANGELOG_UNREADABLE)']])
  })

  it('follows the row filter', () => {
    expect(run({ extraPredicate: (row) => row.facts.kind === 'feature' })).toMatchObject({ count: 1, k: 1, n: 7 })
  })

  it('no feature with readable transitions is unavailable, never 0', () => {
    const unreadable = ROWS.filter((row) => row.facts.key === 'BCIN-7007')
    expect(computeOne('delivery.loop-backs', unreadable, { receipts: RECEIPTS, release: '26.12' })).toMatchObject({ state: 'unavailable', count: null })
  })
})
