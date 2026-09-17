import { escapeHtml } from '../escape.mjs'

const sourceLine = (source) => {
  if (source == null) return 'reviewed unknown'
  return `${source.kind} ${source.id} · ${source.release ?? 'unknown'}`
}

const queueButton = (row, selected) => `
  <button type="button" class="queue-case${row.caseKey === selected ? ' selected' : ''}"
    data-queue-row data-case-key="${escapeHtml(row.caseKey)}"
    aria-pressed="${row.caseKey === selected}">
    <b>${escapeHtml(row.caseKey)}</b>
    <span>${escapeHtml(sourceLine(row.source))}</span>
  </button>`

export function renderCaseQueue({ rows = [], selectedCase = null, note = '' } = {}) {
  const list = Array.isArray(rows) ? rows : []
  if (list.length === 0) {
    return `
      <aside class="case-queue" data-case-queue>
        <p class="eyebrow">CASE QUEUE</p>
        <h2>Evidence to learn from</h2>
        <p data-queue-empty>No tickets in this bounded report-build scope.</p>
      </aside>`
  }
  return `
    <aside class="case-queue" data-case-queue>
      <p class="eyebrow">CASE QUEUE</p>
      <h2>Evidence to learn from</h2>
      ${list.map((row) => queueButton(row, selectedCase)).join('')}
      <p class="note">${escapeHtml(note || 'Source change link recorded. Artifact deployment and historical test execution remain unknown.')}</p>
    </aside>`
}
