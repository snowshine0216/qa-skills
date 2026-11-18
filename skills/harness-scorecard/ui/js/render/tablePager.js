// Paging for the shared data table (SPEC-data-accuracy §4.6): 10 rows per page, Prev and Next,
// "Page x of y · n rows". Pure. The page number per table lives in the URL (`tp`, tableState.js).
export const PAGE_SIZE = 10;

const whole = (page) => (Number.isFinite(page) ? Math.trunc(page) : 1);

// rows: the filtered, sorted rows; page: the wanted page (clamped to 1..pages).
export const pageOf = (rows, page) => {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(Math.max(1, whole(page)), pages);
  return { current, pages, slice: rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE) };
};

const button = (id, page, dir, label, disabled) =>
  `<button type="button" class="bar-button" data-page-table="${id}" data-page="${page}" data-page-dir="${dir}"${disabled ? ' disabled' : ''}>${label}</button>`;

// Nothing when every row fits on one page.
export const pagerHtml = (id, { current, pages }, total) => {
  if (pages <= 1) return '';
  return `<nav class="pager" aria-label="Pages">
    ${button(id, current - 1, 'prev', '‹ Prev', current <= 1)}
    <span class="note" aria-live="polite">Page ${current} of ${pages} · ${total} rows</span>
    ${button(id, current + 1, 'next', 'Next ›', current >= pages)}
  </nav>`;
};
