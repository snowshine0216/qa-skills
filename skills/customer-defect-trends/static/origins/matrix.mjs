import { escapeHtml } from '../escape.mjs'

const labelOf = (value, state) => {
  if (state === 'unknown' || value == null) return 'unknown'
  return String(value)
}

const cellButton = (cell, selected) => {
  const source = cell.sourceReleaseState === 'unknown' ? 'unknown' : (cell.sourceRelease ?? '')
  const report = cell.reportBuildState === 'unknown' ? 'unknown' : (cell.reportBuild ?? '')
  const count = cell.count == null ? '—' : String(cell.count)
  const pressed = selected.sourceRelease === source && selected.reportBuild === report
  return `<td><button type="button" data-origin-cell data-source-release="${escapeHtml(source)}" data-report-build="${escapeHtml(report)}" aria-pressed="${pressed}">${escapeHtml(count)}</button></td>`
}

const header = (column) => `<th>${escapeHtml(labelOf(column.value, column.state))}</th>`

const rowHtml = (row, columns, cells, selected) => {
  const matching = columns.map((column) => cells.find((cell) =>
    cell.sourceRelease === row.value && cell.sourceReleaseState === row.state
    && cell.reportBuild === column.value && cell.reportBuildState === column.state,
  ) ?? {
    sourceRelease: row.value, sourceReleaseState: row.state,
    reportBuild: column.value, reportBuildState: column.state, count: null,
  })
  return `<tr>
    <th scope="row">${escapeHtml(labelOf(row.value, row.state))}</th>
    ${matching.map((cell) => cellButton(cell, selected)).join('')}
  </tr>`
}

export function renderOriginMatrix(matrix = {}, selected = {}) {
  const columns = matrix.columns ?? []
  const rows = matrix.rows ?? []
  const cells = matrix.cells ?? []
  if (columns.length === 0 || rows.length === 0) return ''
  return `
    <div data-origin-matrix-scroll>
      <table data-origin-matrix>
        <thead>
          <tr>
            <th>Source release</th>
            ${columns.map(header).join('')}
          </tr>
        </thead>
        <tbody>
          ${rows.map((row) => rowHtml(row, columns, cells, selected)).join('')}
        </tbody>
      </table>
    </div>
  `
}
