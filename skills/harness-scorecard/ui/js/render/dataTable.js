// A filterable, sortable table (SPEC-nft-authentic §4.8). Pure HTML: rows and one table's state in.
// Dropdown filters take their options from the table's own rows; every header is a button that
// cycles ascending → descending → default order. main.js owns the state and the URL.
import { esc } from '../format.js';
import { applyFilters, optionsFor } from './tableFilters.js';
import { ariaSort, sortRows } from './tableSort.js';

const ARROW = { ascending: ' ▲', descending: ' ▼', none: '' };

// tables: { filters, sorts } for the page → one table's { filters, sort }.
export const tableView = (tables, id) => ({ filters: tables?.filters?.[id] ?? {}, sort: tables?.sorts?.[id] });

const option = (value, current) => `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(value)}</option>`;

const select = (tableId, [column, label], rows, current) => {
  const options = optionsFor(rows, column);
  const values = current && !options.includes(current) ? [current, ...options] : options;
  return `<label class="table-filter">${esc(label)}
      <select data-table="${tableId}" data-column="${column}"><option value="">All</option>${values.map((v) => option(v, current)).join('')}</select></label>`;
};

const filterBar = (tableId, filterColumns, rows, filters, shown) => `<div class="table-filters" role="group" aria-label="Filters">
    ${filterColumns.map((col) => select(tableId, col, rows, filters[col[0]])).join('')}
    <button type="button" class="bar-button" data-clear-table="${tableId}">Clear filters</button>
    <span class="note" aria-live="polite">${shown} of ${rows.length} shown</span>
  </div>`;

const headCell = (tableId, sort) => ({ key, label, cls = '' }) => {
  const state = ariaSort(sort, key);
  return `<th scope="col"${cls ? ` class="${cls}"` : ''} aria-sort="${state}"><button type="button" class="sort-button" data-sort-table="${tableId}" data-sort-column="${key}">${esc(label)}${ARROW[state]}</button></th>`;
};

// A column's sort value: its own accessor, else the row's field of the same name.
const sortValue = (columns) => {
  const accessors = new Map(columns.filter((c) => c.sort).map((c) => [c.key, c.sort]));
  return (row, column) => (accessors.has(column) ? accessors.get(column)(row) : row[column]);
};

// columns: [{ key, label, cls?, sort?(row) }]; filterColumns: [[key, label]]; rowHtml(row) → <tr>.
export const dataTable = ({ id, labelledBy, tableClass = '', columns, filterColumns, rows, view = {}, rowHtml, empty }) => {
  if (!rows.length) return `<p class="empty">${esc(empty)}</p>`;
  const filters = view.filters ?? {};
  const shown = sortRows(applyFilters(rows, filters), view.sort, sortValue(columns));
  const body = shown.map(rowHtml).join('') || `<tr><td colspan="${columns.length}" class="empty">No rows match these filters.</td></tr>`;
  return `${filterBar(id, filterColumns, rows, filters, shown.length)}
    <div class="table-scroll"><table class="data-table ${tableClass}" aria-labelledby="${labelledBy}">
      <thead><tr>${columns.map(headCell(id, view.sort)).join('')}</tr></thead>
      <tbody>${body}</tbody></table></div>`;
};
