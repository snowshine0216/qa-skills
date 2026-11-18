// Per-table column sort (SPEC-nft-authentic §4.8). Pure: asc → desc → default, empty last, rates by value.
import { describe, expect, it } from 'vitest'
import { ariaSort, fromSortQuery, nextSort, sortRows, toSortQuery } from '../../../ui/js/render/tableSort.js'

const ROWS = Object.freeze([
  { key: 'BCIN-10', assignee: 'Bob', rate: [1, 4], labels: ['b'], n: 3 },
  { key: 'BCIN-9', assignee: 'Unassigned', rate: null, labels: [], n: null },
  { key: 'BCIN-100', assignee: 'Ann', rate: [3, 4], labels: ['a', 'z'], n: 10 },
  { key: 'BCIN-2', assignee: '', rate: [0, 0], labels: ['c'], n: 1 },
])
const keys = (rows) => rows.map((r) => r.key)

describe('sortRows', () => {
  it('no sort keeps the default order', () => {
    expect(sortRows(ROWS, undefined)).toBe(ROWS)
    expect(sortRows(ROWS, {})).toBe(ROWS)
  })
  it('text sorts with numbers in order, ascending and descending', () => {
    expect(keys(sortRows(ROWS, { column: 'key', dir: 'asc' }))).toEqual(['BCIN-2', 'BCIN-9', 'BCIN-10', 'BCIN-100'])
    expect(keys(sortRows(ROWS, { column: 'key', dir: 'desc' }))).toEqual(['BCIN-100', 'BCIN-10', 'BCIN-9', 'BCIN-2'])
  })
  it('empty values (blank, dash, Unassigned, empty list, null) sort last in both directions', () => {
    expect(keys(sortRows(ROWS, { column: 'assignee', dir: 'asc' }))).toEqual(['BCIN-100', 'BCIN-10', 'BCIN-9', 'BCIN-2'])
    expect(keys(sortRows(ROWS, { column: 'assignee', dir: 'desc' }))).toEqual(['BCIN-10', 'BCIN-100', 'BCIN-9', 'BCIN-2'])
    expect(keys(sortRows(ROWS, { column: 'labels', dir: 'desc' })).at(-1)).toBe('BCIN-9')
  })
  it('a rate pair sorts by its value, numbers numerically', () => {
    expect(keys(sortRows(ROWS, { column: 'rate', dir: 'desc' }))).toEqual(['BCIN-100', 'BCIN-10', 'BCIN-9', 'BCIN-2'])
    expect(keys(sortRows(ROWS, { column: 'n', dir: 'asc' }))).toEqual(['BCIN-2', 'BCIN-10', 'BCIN-100', 'BCIN-9'])
  })
  it('a rate pair with no denominator [k, 0] is empty and sorts last in both directions', () => {
    expect(keys(sortRows(ROWS, { column: 'rate', dir: 'asc' }))).toEqual(['BCIN-10', 'BCIN-100', 'BCIN-9', 'BCIN-2'])
    expect(keys(sortRows(ROWS, { column: 'rate', dir: 'desc' })).slice(-2)).toEqual(['BCIN-9', 'BCIN-2'])
    const rows = [{ key: 'a', rate: [0, 0] }, { key: 'b', rate: [0, 5] }, { key: 'c', rate: [2, 0] }]
    expect(keys(sortRows(rows, { column: 'rate', dir: 'asc' }))).toEqual(['b', 'a', 'c'])
    expect(keys(sortRows(rows, { column: 'rate', dir: 'desc' }))).toEqual(['b', 'a', 'c'])
  })
  it('an accessor supplies the sort value (a metric result by its value)', () => {
    const rows = [{ key: 'a', m: { value: 0.2 } }, { key: 'b', m: { value: null } }, { key: 'c', m: { value: 0.9 } }]
    expect(keys(sortRows(rows, { column: 'm', dir: 'desc' }, (r, c) => r[c].value))).toEqual(['c', 'a', 'b'])
  })
  it('never mutates its input', () => {
    const before = keys(ROWS)
    sortRows(ROWS, { column: 'key', dir: 'asc' })
    expect(keys(ROWS)).toEqual(before)
  })
})

describe('sort state', () => {
  it('a header cycles asc → desc → default; another header starts at asc', () => {
    const one = nextSort({}, 'escapes', 'key')
    const two = nextSort(one, 'escapes', 'key')
    expect(one).toEqual({ escapes: { column: 'key', dir: 'asc' } })
    expect(two).toEqual({ escapes: { column: 'key', dir: 'desc' } })
    expect(nextSort(two, 'escapes', 'key')).toEqual({ escapes: {} })
    expect(nextSort(two, 'escapes', 'status')).toEqual({ escapes: { column: 'status', dir: 'asc' } })
  })
  it('aria-sort names the state of each header', () => {
    expect(ariaSort({ column: 'key', dir: 'asc' }, 'key')).toBe('ascending')
    expect(ariaSort({ column: 'key', dir: 'desc' }, 'key')).toBe('descending')
    expect(ariaSort({ column: 'key', dir: 'desc' }, 'status')).toBe('none')
    expect(ariaSort(undefined, 'key')).toBe('none')
  })
  it('round-trips through the URL and ignores junk', () => {
    const state = { escapes: { column: 'created', dir: 'desc' }, 'ai-new-feature': { column: 'planRecall', dir: 'asc' } }
    expect(fromSortQuery(toSortQuery({ ...state, features: {} }))).toEqual(state)
    expect(fromSortQuery('escapes.key:up;features.key:asc')).toEqual({ features: { column: 'key', dir: 'asc' } })
  })
})
