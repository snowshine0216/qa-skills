// The shared filterable, sortable table (SPEC-nft-authentic §4.8). Pure HTML: rows and table state in.
import { describe, expect, it } from 'vitest'
import { dataTable, newestUpdateFirst, tableView } from '../../../ui/js/render/dataTable.js'
import { jiraCells, JIRA_COLUMNS, JIRA_FILTERS } from '../../../ui/js/render/tableCells.js'

const ROWS = [
  { key: 'BCIN-1', summary: 'Export <script>x</script>', project: 'BCIN', release: ['26.12', '26.13'], assignee: 'Ann', status: 'Done', labels: ['ai-discovered', 'web'] },
  { key: 'BCVE-2', summary: null, project: 'BCVE', release: [], assignee: null, status: 'To Do', labels: [] },
]
const COLUMNS = [{ key: 'key', label: 'Defect' }, ...JIRA_COLUMNS]
const rowHtml = (r) => `<tr><th scope="row">${r.key}</th>${jiraCells(r)}</tr>`
const table = (view = {}, rows = ROWS) => dataTable({ id: 'escapes', labelledBy: 'h-x', tableClass: 'escape-table', columns: COLUMNS, filterColumns: JIRA_FILTERS, rows, view, rowHtml, empty: 'Nothing here.' })

describe('dataTable', () => {
  it('the five Jira columns follow the key, each header a sort button with aria-sort', () => {
    const html = table()
    expect([...html.matchAll(/data-sort-column="(\w+)"/g)].map((m) => m[1])).toEqual(['key', 'summary', 'project', 'release', 'assignee', 'status', 'labels'])
    expect(html.match(/aria-sort="none"/g)).toHaveLength(7)
    expect(html).toContain('<button type="button" class="sort-button" data-sort-table="escapes" data-sort-column="summary">Summary</button>')
  })
  it('a dropdown per filter column with options from the rows, a clear button and the shown count', () => {
    const html = table()
    expect([...html.matchAll(/data-table="escapes" data-column="(\w+)"/g)].map((m) => m[1])).toEqual(['project', 'release', 'assignee', 'status', 'labels'])
    expect(html).toContain('<option value="ai-discovered">ai-discovered</option>')
    expect(html).toContain('data-clear-table="escapes"')
    expect(html).toContain('2 of 2 shown')
  })
  it('filters rows by label and marks the chosen option', () => {
    const html = table({ filters: { labels: 'web' } })
    expect(html).toContain('1 of 2 shown')
    expect(html).toContain('<option value="web" selected>web</option>')
    expect(html).not.toContain('BCVE-2</th>')
  })
  it('a chosen value no row offers stays selectable, and no match says so', () => {
    const html = table({ filters: { project: 'GONE' } })
    expect(html).toContain('<option value="GONE" selected>GONE</option>')
    expect(html).toContain('No rows match these filters.')
    expect(html).toContain('0 of 2 shown')
  })
  it('a column marked sortable: false gets a plain header, no sort button and no aria-sort', () => {
    const columns = [...COLUMNS, { key: 'evidenceId', label: 'Evidence', sortable: false }]
    const html = dataTable({ id: 'units-hits', labelledBy: 'h-x', columns, filterColumns: [], rows: ROWS, view: {}, rowHtml, empty: 'x' })
    expect(html).toContain('<th scope="col">Evidence</th>')
    expect(html).not.toContain('data-sort-column="evidenceId"')
    expect(html.match(/aria-sort=/g)).toHaveLength(7)
  })
  it('sorts by the chosen column and marks the header', () => {
    const html = table({ sort: { column: 'key', dir: 'desc' } })
    expect(html.indexOf('BCVE-2</th>')).toBeLessThan(html.indexOf('BCIN-1</th>'))
    expect(html).toContain('aria-sort="descending"')
  })
  it('Release shows the fix versions joined, or a dash; an unknown assignee is a dash, not Unassigned', () => {
    const html = table()
    expect(html).toContain('<td class="mono">26.12, 26.13</td>')
    expect(html.split('BCVE-2</th>')[1]).toMatch(/^<td class="cell-summary">.*?<\/td><td class="mono">BCVE<\/td><td class="mono"><span class="muted">—<\/span><\/td><td><span class="muted">—<\/span><\/td>/)
    expect(html).not.toContain('Unassigned')
  })
  it('the Release filter offers each version once and keeps a defect fixed in two releases', () => {
    const html = table({ filters: { release: '26.12' } })
    expect(html).toContain('<option value="26.13">26.13</option>')
    expect(html).toContain('1 of 2 shown')
    expect(html).toContain('BCIN-1</th>')
  })
  it('escapes every Jira text field', () => {
    const html = table()
    expect(html).not.toContain('<script>')
    expect(html).toContain('Export &lt;script&gt;x&lt;/script&gt;')
  })
  it('no rows at all shows the empty text and no filter bar', () => {
    expect(table({}, [])).toBe('<p class="empty">Nothing here.</p>')
  })
})

describe('tableView', () => {
  it('picks one table out of the page state', () => {
    const tables = { filters: { escapes: { project: 'BCIN' } }, sorts: { escapes: { column: 'key', dir: 'asc' } }, pages: { escapes: 2 } }
    expect(tableView(tables, 'escapes')).toEqual({ filters: { project: 'BCIN' }, sort: { column: 'key', dir: 'asc' }, page: 2 })
    expect(tableView(undefined, 'features')).toEqual({ filters: {}, sort: undefined, page: 1 })
  })
})

// SPEC-data-accuracy §4.6: 10 rows per page after filter and sort; newest Jira update first by default.
const many = (n) => Array.from({ length: n }, (_, i) => ({
  key: `BCIN-${100 + i}`, project: i % 2 ? 'BCIN' : 'BCVE', release: [], assignee: null, status: 'Done', labels: [],
  created: `2026-10-${String(1 + i).padStart(2, '0')}`, updated: null,
}))
const keysOf = (html) => [...html.matchAll(/<th scope="row">(BCIN-\d+)<\/th>/g)].map((m) => m[1])
const paged = (view = {}, rows = many(24), extra = {}) => dataTable({ id: 'escapes', labelledBy: 'h-x', columns: COLUMNS, filterColumns: JIRA_FILTERS, rows, view, rowHtml, empty: 'Nothing here.', ...extra })

describe('dataTable paging', () => {
  it('shows 10 rows and a pager when there are more', () => {
    const html = paged()
    expect(keysOf(html)).toHaveLength(10)
    expect(html).toContain('Page 1 of 3 · 24 rows')
    expect(html).toContain('24 of 24 shown')
  })
  it('the page in the view picks the slice', () => {
    expect(keysOf(paged({ page: 3 }))).toEqual(['BCIN-120', 'BCIN-121', 'BCIN-122', 'BCIN-123'])
  })
  it('paging applies after the filter and sort, and the filter note counts every match', () => {
    const html = paged({ filters: { project: 'BCIN' }, sort: { column: 'key', dir: 'desc' }, page: 2 })
    expect(html).toContain('12 of 24 shown')
    expect(html).toContain('Page 2 of 2 · 12 rows')
    expect(keysOf(html)).toEqual(['BCIN-103', 'BCIN-101'])
  })
  it('no pager when everything fits on one page', () => {
    expect(paged({}, many(10))).not.toContain('data-page-table')
    expect(table()).not.toContain('data-page-table')
  })
})

describe('dataTable default order', () => {
  const rows = [
    { key: 'BCIN-1', created: '2026-10-01', updated: '2026-11-10' },
    { key: 'BCIN-2', created: '2026-10-20', updated: null },
    { key: 'BCIN-3', created: '2026-10-05', updated: '2026-11-15' },
    { key: 'BCIN-4', created: null, updated: null },
    { key: 'BCIN-5', created: '2026-10-20', updated: null },
  ].map((r) => ({ ...r, project: 'BCIN', release: [], assignee: null, status: null, labels: [] }))

  it('without a header sort: updated newest first, else created, then key; rows with neither last', () => {
    expect(keysOf(paged({}, rows, { defaultSort: newestUpdateFirst }))).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2', 'BCIN-5', 'BCIN-4'])
  })
  it('a header sort replaces the default order', () => {
    expect(keysOf(paged({ sort: { column: 'key', dir: 'asc' } }, rows, { defaultSort: newestUpdateFirst }))).toEqual(['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4', 'BCIN-5'])
  })
  it('a sort cycled back to none returns to the default order', () => {
    expect(keysOf(paged({ sort: {} }, rows, { defaultSort: newestUpdateFirst }))[0]).toBe('BCIN-3')
  })
  it('a table with no default keeps its rows in the order given', () => {
    expect(keysOf(paged({}, rows))).toEqual(['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4', 'BCIN-5'])
  })
  it('never reorders the rows it was given', () => {
    const before = rows.map((r) => r.key)
    paged({}, rows, { defaultSort: newestUpdateFirst })
    expect(rows.map((r) => r.key)).toEqual(before)
  })
})
