import { describe, it, expect } from 'vitest'
import { gridProblems, gridSearchTerms, hasGridKind, GRID_UNIT_KINDS } from '../lib/gridLayout.mjs'

const grid = (over = {}) => ({
  page_by: [{ name: 'Year', kind: 'attribute' }],
  rows: [{ name: 'Age Groups', kind: 'custom-group' }],
  columns: [{ name: 'Cost', kind: 'metric' }, { name: 'DMCost2', kind: 'derived-metric' }],
  report_objects: [{ name: 'Region', kind: 'attribute' }],
  ...over,
})

describe('gridProblems', () => {
  it('accepts a full layout', () => {
    expect(gridProblems(grid())).toEqual([])
  })

  it('accepts a layout that records only some zones (an absent zone means not recorded)', () => {
    expect(gridProblems({ rows: [{ name: 'Region', kind: 'attribute' }] })).toEqual([])
  })

  it('accepts the optional subtotals flag, source and recorded_at', () => {
    expect(gridProblems(grid({ subtotals: true, source: 'owner', recorded_at: '2026-12-01' }))).toEqual([])
  })

  it('accepts an object prompt unit named by the objects it lists', () => {
    expect(gridProblems({ rows: [{ kind: 'object-prompt', members: ['Category', 'Subcategory'] }] })).toEqual([])
  })

  it('rejects a non-object grid', () => {
    expect(gridProblems([])).toEqual(['grid must be an object'])
  })

  it('rejects an unknown zone', () => {
    expect(gridProblems({ filters: [] })).toEqual(['grid has unknown key filters'])
  })

  it('rejects a zone that is not an array', () => {
    expect(gridProblems({ rows: 'Region' })).toEqual(['grid.rows must be an array'])
  })

  it('rejects an unknown unit kind', () => {
    expect(gridProblems({ rows: [{ name: 'X', kind: 'widget' }] }))
      .toEqual([`grid.rows[0].kind must be one of ${GRID_UNIT_KINDS.join(', ')}`])
  })

  it('rejects a unit with neither a name nor members', () => {
    expect(gridProblems({ rows: [{ kind: 'attribute' }] }))
      .toEqual(['grid.rows[0] needs a name or a non-empty members list'])
  })

  it('rejects a non-boolean subtotals flag', () => {
    expect(gridProblems({ subtotals: 'yes' })).toEqual(['grid.subtotals must be a boolean'])
  })
})

describe('gridSearchTerms', () => {
  it('lists unit names, members and kinds', () => {
    const terms = gridSearchTerms({ rows: [{ name: 'Age Groups', kind: 'custom-group' }, { kind: 'object-prompt', members: ['Category'] }] })
    expect(terms).toEqual(['Age Groups', 'custom-group', 'Category', 'object-prompt'])
  })

  it('is empty when no grid is recorded', () => {
    expect(gridSearchTerms(undefined)).toEqual([])
  })
})

describe('hasGridKind', () => {
  it('finds a kind on page-by, rows or columns', () => {
    expect(hasGridKind(grid(), 'custom-group')).toBe(true)
    expect(hasGridKind(grid(), 'derived-metric')).toBe(true)
  })

  it('does not count a unit that is only in Report Objects', () => {
    expect(hasGridKind(grid({ page_by: [] }), 'attribute')).toBe(false)
  })

  it('is false when no grid is recorded', () => {
    expect(hasGridKind(undefined, 'metric')).toBe(false)
  })
})
