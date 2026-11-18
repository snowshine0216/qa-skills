// The shared filterable, sortable table (SPEC-nft-authentic §4.8). Pure HTML: rows and table state in.
import { describe, expect, it } from 'vitest'
import { dataTable, tableView } from '../../../ui/js/render/dataTable.js'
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
    const tables = { filters: { escapes: { project: 'BCIN' } }, sorts: { escapes: { column: 'key', dir: 'asc' } } }
    expect(tableView(tables, 'escapes')).toEqual({ filters: { project: 'BCIN' }, sort: { column: 'key', dir: 'asc' } })
    expect(tableView(undefined, 'features')).toEqual({ filters: {}, sort: undefined })
  })
})
