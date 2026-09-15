import { escapeHtml } from '../escape.mjs'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function text(value) {
  return value == null ? '' : String(value)
}

function isMatrixOpen({ matrix = null, requestedContext = null, unavailableReason = null } = {}) {
  return matrix != null || requestedContext != null || Boolean(unavailableReason)
}

function cellsOf(matrix) {
  return listed(matrix?.matrix?.cells ?? matrix?.cells)
}

function releaseOf({ context = null, requestedContext = null } = {}) {
  return context?.featureRelease ?? requestedContext?.featureRelease ?? '—'
}

function unavailableMarkup(reason) {
  if (!reason) return ''
  return `<p data-unavailable-reason>${escapeHtml(text(reason))}</p>`
}

function cellMarkup(cell) {
  const id = text(cell.cellId ?? cell.id)
  return `
          <li data-matrix-cell data-cell-id="${escapeHtml(id)}">
            ${escapeHtml(id)}
          </li>`
}

export function renderTestMatrix(state = {}) {
  if (!isMatrixOpen(state)) return ''
  const cells = cellsOf(state.matrix)
  const release = releaseOf(state)
  return `
    <aside class="drawer" data-test-matrix data-matrix-release="${escapeHtml(text(release))}">
      <button type="button" class="close" data-matrix-close aria-label="Close test matrix">×</button>
      <p class="eyebrow">TEST MATRIX</p>
      <h2>Pinned release ${escapeHtml(text(release))}</h2>
      <p>Collection is available without a computed metric. Case scope and release scope stay distinct.</p>
      ${unavailableMarkup(state.unavailableReason)}
      <ol>
        ${cells.map((cell) => cellMarkup(cell)).join('')}
      </ol>
    </aside>`
}
