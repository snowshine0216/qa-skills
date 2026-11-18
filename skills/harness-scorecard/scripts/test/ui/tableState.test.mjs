// Page state ↔ per-table filters and sorts (SPEC-nft-authentic §4.8). Pure: a page state in, a patch out.
import { describe, expect, it } from 'vitest'
import { clearPatch, filterPatch, pagePatch, sortPatch, tablesOf } from '../../../ui/js/tableState.js'
import { DEFAULT_STATE, stateFromSearch, urlFor, withPageReset } from '../../../ui/js/state.js'

describe('table state patches', () => {
  const state = stateFromSearch('?range=30d&tf=escapes.project:BCIN&ts=features.leaked:desc')

  it('reads the tables out of the page state', () => {
    expect(tablesOf(state)).toEqual({ filters: { escapes: { project: 'BCIN' } }, sorts: { features: { column: 'leaked', dir: 'desc' } }, pages: {} })
  })
  it('a filter change merges into its table and leaves the others', () => {
    expect(filterPatch(state, 'escapes', 'labels', 'web')).toEqual({ tf: 'escapes.project:BCIN;escapes.labels:web', tp: '' })
    expect(filterPatch(state, 'features', 'status', 'Done')).toEqual({ tf: 'escapes.project:BCIN;features.status:Done', tp: '' })
    expect(filterPatch(state, 'escapes', 'project', '')).toEqual({ tf: '', tp: '' })
  })
  it('clear resets one table', () => {
    expect(clearPatch({ ...state, tf: 'escapes.project:BCIN;features.status:Done' }, 'escapes')).toEqual({ tf: 'features.status:Done', tp: '' })
  })
  it('a header click advances that table only', () => {
    expect(sortPatch(state, 'features', 'leaked')).toEqual({ ts: '', tp: '' })
    expect(sortPatch(state, 'escapes', 'key')).toEqual({ ts: 'features.leaked:desc;escapes.key:asc', tp: '' })
  })
})

// SPEC-data-accuracy §4.6: the page per table lives in `tp` (id:n,…); page 1 is never written.
describe('table pages', () => {
  const state = stateFromSearch('?tp=escapes:2,features:3')

  it('reads the pages out of the page state, ignoring malformed parts', () => {
    expect(tablesOf(state).pages).toEqual({ escapes: 2, features: 3 })
    expect(tablesOf(stateFromSearch('?tp=escapes:x,Bad:2,ok:0,ai-regression:4,features:-1')).pages).toEqual({ 'ai-regression': 4 })
  })
  it('a pager click sets that table only, and page 1 drops out of the URL', () => {
    expect(pagePatch(state, 'escapes', 3)).toEqual({ tp: 'escapes:3,features:3' })
    expect(pagePatch(state, 'untagged', 2)).toEqual({ tp: 'escapes:2,features:3,untagged:2' })
    expect(pagePatch(state, 'escapes', 1)).toEqual({ tp: 'features:3' })
    expect(pagePatch(state, 'escapes', Number.NaN)).toEqual({ tp: 'features:3' })
  })
  it('a filter, clear or sort change returns that table to page 1 and keeps the others', () => {
    expect(filterPatch(state, 'escapes', 'project', 'BCIN').tp).toBe('features:3')
    expect(clearPatch(state, 'features').tp).toBe('escapes:2')
    expect(sortPatch(state, 'escapes', 'key').tp).toBe('features:3')
  })
  it('the page survives a reload (urlFor → stateFromSearch)', () => {
    const url = new URL(urlFor('/', { ...DEFAULT_STATE, ...pagePatch(DEFAULT_STATE, 'ai-new-feature', 2) }, '#new-feature-test'), 'http://127.0.0.1')
    expect(url.search).toBe('?tp=ai-new-feature%3A2')
    expect(tablesOf(stateFromSearch(url.search)).pages).toEqual({ 'ai-new-feature': 2 })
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
      filters: { escapes: VALUES }, sorts: { features: { column: 'leaked', dir: 'asc' } }, pages: {},
    })
  })
})

// A page number means nothing once the rows change: a span or dimension-filter change sends every
// table back to page 1; anything else keeps the pages.
describe('global changes reset table pages', () => {
  const state = stateFromSearch('?tp=escapes:2,features:3&project=BCIN')

  it.each([
    [{ range: '7d' }], [{ range: 'custom', from: '2026-11-01', to: '2026-11-10' }], [{ project: 'BCVE' }],
    [{ project: '' }], [{ feature: 'BCIN-9416' }], [Object.fromEntries(['project', 'view', 'job', 'model', 'feature'].map((d) => [d, '']))],
  ])('%j → every table back to page 1', (patch) => {
    expect(withPageReset(state, patch)).toEqual({ ...patch, tp: '' })
  })

  it.each([[{ range: 'all' }], [{ project: 'BCIN' }], [{ bdMetric: 'x' }], [{ ddQuery: 'grid' }], [{ tp: 'escapes:4' }]])('%j → pages kept', (patch) => {
    expect(withPageReset(state, patch)).toEqual(patch)
  })

  it('never mutates the patch', () => {
    const patch = Object.freeze({ range: '30d' })
    expect(withPageReset(state, patch)).not.toBe(patch)
    expect(patch).toEqual({ range: '30d' })
  })
})
