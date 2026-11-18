// Per-table column sort (spec §4.8). Pure. State: { [tableId]: { column, dir: 'asc' | 'desc' } }.
// Clicking a header sorts ascending, a second click descending, a third returns to the default order.
// Empty values sort last in both directions; rate pairs [k, n] sort by k / n; lists by their joined text.

const isEmpty = (v) => v === null || v === undefined || v === '' || v === '—' || (Array.isArray(v) && v.length === 0);

const keyOf = (v) => {
  if (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number')) return v[1] ? v[0] / v[1] : -1;
  if (Array.isArray(v)) return v.join(', ');
  return v;
};

const compare = (a, b) => {
  const x = keyOf(a);
  const y = keyOf(b);
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  return String(x).localeCompare(String(y), 'en', { numeric: true });
};

export const sortRows = (rows, sort) => {
  if (!sort?.column) return rows;
  const sign = sort.dir === 'desc' ? -1 : 1;
  return [...rows].sort((r1, r2) => {
    const a = r1[sort.column];
    const b = r2[sort.column];
    if (isEmpty(a) || isEmpty(b)) return Number(isEmpty(a)) - Number(isEmpty(b));
    return sign * compare(a, b);
  });
};

const NEXT = { undefined: 'asc', asc: 'desc', desc: undefined };

export const nextSort = (state, tableId, column) => {
  const current = state[tableId];
  const dir = current?.column === column ? NEXT[current.dir] : 'asc';
  return { ...state, [tableId]: dir ? { column, dir } : {} };
};

export const ariaSort = (sort, column) => {
  if (sort?.column !== column) return 'none';
  return sort.dir === 'desc' ? 'descending' : 'ascending';
};

// URL: ?s=<table>.<column>:<dir>;…
export const toSortQuery = (state) => Object.entries(state)
  .filter(([, s]) => s.column)
  .map(([table, s]) => `${table}.${s.column}:${s.dir}`).join(';');

export const fromSortQuery = (query) => String(query ?? '').split(';').filter(Boolean).reduce((state, part) => {
  const match = /^([a-z-]+)\.([a-zA-Z]+):(asc|desc)$/.exec(part);
  return match ? { ...state, [match[1]]: { column: match[2], dir: match[3] } } : state;
}, {});
