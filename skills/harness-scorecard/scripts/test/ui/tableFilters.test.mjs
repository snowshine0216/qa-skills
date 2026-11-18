// Per-table dropdown filters (SPEC-nft-authentic §4.8). Pure: options, filtering incl. labels, URL state.
import { describe, expect, it } from 'vitest'
import { applyFilters, clearTable, fromQuery, optionsFor, setFilter, toQuery } from '../../../ui/js/render/tableFilters.js'

const ROWS = Object.freeze([
  { key: 'BCIN-1', project: 'BCIN', release: ['26.04', '26.12'], assignee: 'Ann', status: 'Done', labels: ['ai-discovered', 'web'], feature: ['BCIN-100'] },
  { key: 'BCVE-2', project: 'BCVE', release: [], assignee: 'Unassigned', status: null, labels: [], feature: ['BCVE-9', 'BCIN-100'] },
  { key: 'BCIN-3', project: 'BCIN', release: ['26.10'], assignee: null, status: 'To Do', labels: ['ai-filed'], feature: [] },
])

describe('optionsFor', () => {
  it('takes the distinct values of the rows, sorted with numbers in order; a missing value is a dash', () => {
    expect(optionsFor(ROWS, 'project')).toEqual(['BCIN', 'BCVE'])
    expect(optionsFor(ROWS, 'status')).toEqual(['—', 'Done', 'To Do'])
  })
  it('a list column offers each of its values once', () => {
    expect(optionsFor(ROWS, 'labels')).toEqual(['ai-discovered', 'ai-filed', 'web'])
    expect(optionsFor(ROWS, 'feature')).toEqual(['BCIN-100', 'BCVE-9'])
    expect(optionsFor(ROWS, 'release')).toEqual(['26.04', '26.10', '26.12'])
  })
  it('a missing assignee is a dash, apart from a genuine Unassigned', () => {
    expect(optionsFor(ROWS, 'assignee')).toEqual(['—', 'Ann', 'Unassigned'])
  })
})

describe('applyFilters', () => {
  it('no filter or an empty value keeps every row', () => {
    expect(applyFilters(ROWS)).toEqual(ROWS)
    expect(applyFilters(ROWS, { project: '' })).toEqual(ROWS)
  })
  it('every set column must match', () => {
    expect(applyFilters(ROWS, { project: 'BCIN', status: 'Done' }).map((r) => r.key)).toEqual(['BCIN-1'])
  })
  it('a list column keeps rows that carry the chosen value (any label)', () => {
    expect(applyFilters(ROWS, { labels: 'web' }).map((r) => r.key)).toEqual(['BCIN-1'])
    expect(applyFilters(ROWS, { feature: 'BCIN-100' }).map((r) => r.key)).toEqual(['BCIN-1', 'BCVE-2'])
  })
  it('Release is a list: a defect fixed in two releases matches either one', () => {
    expect(applyFilters(ROWS, { release: '26.12' }).map((r) => r.key)).toEqual(['BCIN-1'])
    expect(applyFilters(ROWS, { release: '26.04' }).map((r) => r.key)).toEqual(['BCIN-1'])
  })
  it('the dash option matches a missing value', () => {
    expect(applyFilters(ROWS, { status: '—' }).map((r) => r.key)).toEqual(['BCVE-2'])
  })
  it('never mutates its input', () => {
    const before = JSON.stringify(ROWS)
    applyFilters(ROWS, { project: 'BCIN' })
    expect(JSON.stringify(ROWS)).toBe(before)
  })
})

describe('filter state', () => {
  it('setFilter returns a new state per table and drops an emptied column', () => {
    const one = setFilter({}, 'escapes', 'project', 'BCIN')
    const two = setFilter(one, 'escapes', 'labels', 'web')
    expect(one).toEqual({ escapes: { project: 'BCIN' } })
    expect(two).toEqual({ escapes: { project: 'BCIN', labels: 'web' } })
    expect(setFilter(two, 'escapes', 'project', '')).toEqual({ escapes: { labels: 'web' } })
  })
  it('clearTable resets one table only', () => {
    const state = { escapes: { project: 'BCIN' }, features: { status: 'Done' } }
    expect(clearTable(state, 'escapes')).toEqual({ escapes: {}, features: { status: 'Done' } })
  })
})

describe('URL state', () => {
  it('round-trips, including values with separators', () => {
    const state = { 'ai-new-feature': { labels: 'a:b;c', release: '26.04, 26.10' }, features: { assignee: 'Ann Lee' } }
    expect(fromQuery(toQuery(state))).toEqual(state)
  })
  it('an empty table writes nothing, and junk parts are ignored', () => {
    expect(toQuery({ escapes: {} })).toBe('')
    expect(fromQuery('bad;escapes.project:BCIN;x.y:%E0%A4%A')).toEqual({ escapes: { project: 'BCIN' } })
    expect(fromQuery(null)).toEqual({})
  })
})
