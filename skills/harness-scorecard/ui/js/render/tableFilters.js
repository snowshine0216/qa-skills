// Per-table dropdown filters (SPEC-nft-authentic §4.8). Pure: options from rows, rows through a
// filter, URL state. State shape: { [tableId]: { [column]: value } }; an empty value means "All".
// A list column (labels, release, feature) matches a row that carries the chosen value.
export const EMPTY_OPTION = '—';

const valuesOf = (row, column) => {
  const value = row[column];
  if (Array.isArray(value)) return value.map(String);
  return [value === null || value === undefined || value === '' ? EMPTY_OPTION : String(value)];
};

const byText = (a, b) => a.localeCompare(b, 'en', { numeric: true });

export const optionsFor = (rows, column) => [...new Set(rows.flatMap((r) => valuesOf(r, column)))].sort(byText);

const matches = (row, column, value) => valuesOf(row, column).includes(value);

export const applyFilters = (rows, filters = {}) =>
  rows.filter((r) => Object.entries(filters).every(([column, value]) => !value || matches(r, column, value)));

export const setFilter = (state, tableId, column, value) => {
  const table = { ...(state[tableId] ?? {}), [column]: value };
  const kept = Object.fromEntries(Object.entries(table).filter(([, v]) => v));
  return { ...state, [tableId]: kept };
};

export const clearTable = (state, tableId) => ({ ...state, [tableId]: {} });

// URL: <table>.<column>:<value>;… with URI-encoded values (kept in the page's `tf` parameter).
export const toQuery = (state) => Object.entries(state)
  .flatMap(([table, cols]) => Object.entries(cols).map(([col, v]) => `${table}.${col}:${encodeURIComponent(v)}`))
  .join(';');

const PART = /^([a-z][a-z0-9-]*)\.([a-zA-Z][a-zA-Z0-9]*):(.+)$/;

const decoded = (raw) => {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
};

export const fromQuery = (query) => String(query ?? '').split(';').filter(Boolean).reduce((state, part) => {
  const match = PART.exec(part);
  const value = match ? decoded(match[3]) : null;
  return value ? setFilter(state, match[1], match[2], value) : state;
}, {});
