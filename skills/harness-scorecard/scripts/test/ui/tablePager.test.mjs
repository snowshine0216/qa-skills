// Paging for the shared data table (SPEC-data-accuracy §4.6). Pure: rows and a page in, a slice out.
import { describe, expect, it } from 'vitest'
import { PAGE_SIZE, pageOf, pagerHtml } from '../../../ui/js/render/tablePager.js'

const rows = (n) => Array.from({ length: n }, (_, i) => ({ i }))

describe('pageOf', () => {
  it('pages hold 10 rows', () => {
    expect(PAGE_SIZE).toBe(10)
    const page = pageOf(rows(24), 1)
    expect(page).toMatchObject({ current: 1, pages: 3 })
    expect(page.slice.map((r) => r.i)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
  it('the last page holds the rest', () => {
    expect(pageOf(rows(24), 3).slice.map((r) => r.i)).toEqual([20, 21, 22, 23])
  })
  it('a page past the end or before the start is clamped', () => {
    expect(pageOf(rows(24), 9).current).toBe(3)
    expect(pageOf(rows(24), 0).current).toBe(1)
    expect(pageOf(rows(24), Number.NaN).current).toBe(1)
    expect(pageOf(rows(24), undefined).current).toBe(1)
  })
  it('no rows is one empty page', () => {
    expect(pageOf([], 2)).toEqual({ current: 1, pages: 1, slice: [] })
  })
  it('never hands out the rows array itself', () => {
    const list = rows(3)
    expect(pageOf(list, 1).slice).not.toBe(list)
  })
})

describe('pagerHtml', () => {
  it('nothing when everything fits on one page', () => {
    expect(pagerHtml('escapes', { current: 1, pages: 1 }, 7)).toBe('')
  })
  it('Prev, "Page x of y · n rows", Next, each button naming its table and target page', () => {
    const html = pagerHtml('escapes', { current: 2, pages: 3 }, 24)
    expect(html).toContain('Page 2 of 3 · 24 rows')
    expect(html).toMatch(/<button type="button" class="bar-button" data-page-table="escapes" data-page="1" data-page-dir="prev">‹ Prev<\/button>/)
    expect(html).toMatch(/<button type="button" class="bar-button" data-page-table="escapes" data-page="3" data-page-dir="next">Next ›<\/button>/)
  })
  it('Prev is disabled on the first page and Next on the last', () => {
    expect(pagerHtml('t', { current: 1, pages: 2 }, 12)).toMatch(/data-page-dir="prev" disabled>/)
    expect(pagerHtml('t', { current: 2, pages: 2 }, 12)).toMatch(/data-page-dir="next" disabled>/)
    expect(pagerHtml('t', { current: 2, pages: 2 }, 12)).not.toMatch(/data-page-dir="prev" disabled>/)
  })
})
