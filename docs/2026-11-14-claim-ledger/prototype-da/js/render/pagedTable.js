// A paginated table (spec §4.6): 10 rows per page, newest update first by default. Pure HTML.
import { esc } from '../format.js';

export const PAGE_SIZE = 10;

export const pageOf = (rows, page) => {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), pages);
  return { current, pages, slice: rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE) };
};

const pager = (id, { current, pages }, total) => `<nav class="pager" aria-label="Pages">
    <button type="button" class="bar-button" data-page-table="${id}" data-page="${current - 1}" ${current <= 1 ? 'disabled' : ''}>‹ Prev</button>
    <span class="note" aria-live="polite">Page ${current} of ${pages} · ${total} rows</span>
    <button type="button" class="bar-button" data-page-table="${id}" data-page="${current + 1}" ${current >= pages ? 'disabled' : ''}>Next ›</button>
  </nav>`;

// columns: [{ label, cls? }]; rowHtml(row) → <tr>.
export const pagedTable = ({ id, caption, columns, rows, page = 1, rowHtml, empty = 'Nothing here.' }) => {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  const p = pageOf(rows, page);
  return `<div class="table-scroll"><table class="data-table proto-table">
      ${caption ? `<caption>${caption}</caption>` : ''}
      <thead><tr>${columns.map((c) => `<th scope="col"${c.cls ? ` class="${c.cls}"` : ''}>${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${p.slice.map(rowHtml).join('')}</tbody></table></div>
    ${p.pages > 1 ? pager(id, p, rows.length) : ''}`;
};
