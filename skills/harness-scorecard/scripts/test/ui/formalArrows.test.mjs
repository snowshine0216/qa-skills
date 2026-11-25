// The coverage heatmap's data (SPEC formal-integration S3): rows = From states in reading order, columns = steps,
// each cell the arrows (different To) it holds, each arrow coloured by which plan covers it. Pure.
import { describe, expect, it } from 'vitest'
import { heatmapOf } from '../../lib/ui/formalArrows.mjs'

const LIVE = 'Editor live, matches saved'
const LIVE_RO = 'Editor live, matches saved, Report Objects changed (unsaved)'
const PAUSED = 'Editor paused, matches saved'
const ASKED = 'Asked: save your report?, Report Objects changed (unsaved)'
const arrow = (n, from, step, to, cases, notTested = null) => ({ n, from, step, to, cases, notTested })
const ARROWS = [
  arrow(1, ASKED, 'you choose Save', 'Report closed', ['TC-02']),
  arrow(2, ASKED, 'you choose Save', 'Consumption, saved report', ['TC-02']),
  arrow(3, LIVE, 'you click x on a chip', LIVE_RO, ['TC-08']),
  arrow(4, LIVE, 'you click x on a chip', 'Editor live, matches saved, grid changed (unsaved)', [], 'today\'s behavior'),
  arrow(5, PAUSED, 'you click x on a chip', 'Editor paused, matches saved, grid changed (unsaved)', [], 'grid-only'),
  arrow(6, LIVE_RO, 'you save or save as', LIVE, []  , 'base'),
]
const old = (a, frozen) => ({ n: a.n, from: a.from, step: a.step, to: a.to, cases: 'TC-01 s1', frozen })
const COMPARE = { against: 'BCIN-6386', at: '2026-11-25T06:10:00Z', arrows: [old(ARROWS[0], true), old(ARROWS[3], false), old(ARROWS[4], true), { ...old(ARROWS[1], true), to: 'Nowhere' }] }

describe('heatmapOf with a comparison', () => {
  const map = heatmapOf(ARROWS, COMPARE)

  it('rows are From states in reading order, columns the steps; each cell lists its arrows by n', () => {
    expect(map.rows.map((r) => r.from)).toEqual([LIVE, LIVE_RO, PAUSED, ASKED])
    expect(map.columns.map((c) => c.step)).toEqual(['you choose Save', 'you click x on a chip', 'you save or save as'])
    expect(map.rows[0].cells).toEqual([[], [3, 4], []])
    expect(map.rows[3].cells).toEqual([[1, 2], [], []])
  })

  it('each arrow: both plans, model plan only, old plan only or neither, with the old plan at freeze or final', () => {
    const status = Object.fromEntries(map.arrows.map((a) => [a.n, a.status]))
    expect(status).toEqual({
      1: { frozen: 'both', final: 'both' }, 2: { frozen: 'model', final: 'model' }, 3: { frozen: 'model', final: 'model' },
      4: { frozen: 'neither', final: 'old' }, 5: { frozen: 'old', final: 'old' }, 6: { frozen: 'neither', final: 'neither' },
    })
    expect(map.arrows.find((a) => a.n === 4).old).toEqual({ cases: 'TC-01 s1', frozen: false })
    expect(map.arrows.find((a) => a.n === 3).old).toBe(null)
  })

  it('row and column totals, and the summary tiles, per old-plan mode', () => {
    expect(map.modes).toEqual(['frozen', 'final'])
    expect(map.rows[0].totals).toEqual({ frozen: { both: 0, model: 1, old: 0, neither: 1 }, final: { both: 0, model: 1, old: 1, neither: 0 } })
    expect(map.columns[1].totals.final).toEqual({ both: 0, model: 1, old: 2, neither: 0 })
    expect(map.totals).toEqual({ frozen: { both: 1, model: 2, old: 1, neither: 2 }, final: { both: 1, model: 2, old: 2, neither: 1 } })
    expect(map.tiles).toEqual({
      frozen: { arrows: 6, model: 3, old: 2, both: 1, neither: 2 },
      final: { arrows: 6, model: 3, old: 3, both: 1, neither: 1 },
    })
  })

  it('the comparison: which plan, when, and how many of its arrows match no model arrow', () => {
    expect(map.compare).toEqual({ against: 'BCIN-6386', at: '2026-11-25T06:10:00Z', unmatched: 1 })
  })
})

describe('heatmapOf with no comparison', () => {
  const map = heatmapOf(ARROWS, null)

  it('arrows are just covered by a case or not tested', () => {
    expect(map.modes).toEqual(['plain'])
    expect(map.compare).toBe(null)
    expect(map.arrows.map((a) => a.status.plain)).toEqual(['covered', 'covered', 'covered', 'not-tested', 'not-tested', 'not-tested'])
    expect(map.tiles).toEqual({ plain: { arrows: 6, covered: 3, 'not-tested': 3 } })
    expect(map.rows[0].totals).toEqual({ plain: { covered: 1, 'not-tested': 1 } })
  })

  it('no arrows: null, so the tab says "not recorded"', () => {
    expect(heatmapOf([], null)).toBe(null)
  })
})
