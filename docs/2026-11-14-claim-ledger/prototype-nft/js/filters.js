// Per-table dropdown filters (spec §4.8). Pure: options from rows, rows through a filter, URL state.
// State shape: { [tableId]: { [column]: value } }; an empty value means "All".
// A list column (labels) matches a row that carries the chosen value.

const valuesOf = (row, column) => {
  const value = row[column];
  if (Array.isArray(value)) return value;
  return [value ?? '—'];
};

export const optionsFor = (rows, column) =>
  [...new Set(rows.flatMap((r) => valuesOf(r, column)))].map(String)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

const matches = (row, column, value) => valuesOf(row, column).map(String).includes(value);

export const applyFilters = (rows, filters = {}) =>
  rows.filter((r) => Object.entries(filters).every(([column, value]) => !value || matches(r, column, value)));

export const setFilter = (state, tableId, column, value) => {
  const table = { ...(state[tableId] ?? {}), [column]: value };
  const kept = Object.fromEntries(Object.entries(table).filter(([, v]) => v));
  return { ...state, [tableId]: kept };
};

export const clearTable = (state, tableId) => ({ ...state, [tableId]: {} });

// URL: ?f=<table>.<column>:<value>;… (values are URI-encoded).
export const toQuery = (state) => Object.entries(state)
  .flatMap(([table, cols]) => Object.entries(cols).map(([col, v]) => `${table}.${col}:${encodeURIComponent(v)}`))
  .join(';');

export const fromQuery = (query) => String(query ?? '').split(';').filter(Boolean).reduce((state, part) => {
  const match = /^([a-z-]+)\.([a-zA-Z]+):(.*)$/.exec(part);
  if (!match) return state;
  const [, table, col, raw] = match;
  try {
    return setFilter(state, table, col, decodeURIComponent(raw));
  } catch {
    return state;
  }
}, {});
