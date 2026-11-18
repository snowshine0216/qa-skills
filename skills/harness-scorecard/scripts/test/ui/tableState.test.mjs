// Page state ↔ per-table filters and sorts (SPEC-nft-authentic §4.8). Pure: a page state in, a patch out.
import { describe, expect, it } from 'vitest'
import { clearPatch, filterPatch, sortPatch, tablesOf } from '../../../ui/js/tableState.js'
import { DEFAULT_STATE, stateFromSearch, urlFor } from '../../../ui/js/state.js'

describe('table state patches', () => {
  const state = stateFromSearch('?range=30d&tf=escapes.project:BCIN&ts=features.leaked:desc')

  it('reads the tables out of the page state', () => {
    expect(tablesOf(state)).toEqual({ filters: { escapes: { project: 'BCIN' } }, sorts: { features: { column: 'leaked', dir: 'desc' } } })
  })
  it('a filter change merges into its table and leaves the others', () => {
    expect(filterPatch(state, 'escapes', 'labels', 'web')).toEqual({ tf: 'escapes.project:BCIN;escapes.labels:web' })
    expect(filterPatch(state, 'features', 'status', 'Done')).toEqual({ tf: 'escapes.project:BCIN;features.status:Done' })
    expect(filterPatch(state, 'escapes', 'project', '')).toEqual({ tf: '' })
  })
  it('clear resets one table', () => {
    expect(clearPatch({ ...state, tf: 'escapes.project:BCIN;features.status:Done' }, 'escapes')).toEqual({ tf: 'features.status:Done' })
  })
  it('a header click advances that table only', () => {
    expect(sortPatch(state, 'features', 'leaked')).toEqual({ ts: '' })
    expect(sortPatch(state, 'escapes', 'key')).toEqual({ ts: 'features.leaked:desc;escapes.key:asc' })
  })
})

describe('table state through the page URL', () => {
  it('round-trips filter values with %, &, #, +, a space and Chinese characters (urlFor → stateFromSearch)', () => {
    const VALUES = { project: '100% done', labels: 'a&b=c', release: '26.12 #2', assignee: 'Li+Wang 李 王', status: '进行中' }
    const state = Object.entries(VALUES).reduce(
      (acc, [column, value]) => ({ ...acc, ...filterPatch(acc, 'escapes', column, value) }),
      { ...DEFAULT_STATE, ...sortPatch(DEFAULT_STATE, 'features', 'leaked') },
    )
    const url = new URL(urlFor('/', state, '#new-feature-test'), 'http://127.0.0.1')
    expect(url.hash).toBe('#new-feature-test')
    expect(tablesOf(stateFromSearch(url.search))).toEqual({
      filters: { escapes: VALUES }, sorts: { features: { column: 'leaked', dir: 'asc' } },
    })
  })
})
