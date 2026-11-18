// Per-table column sort (SPEC-nft-authentic §4.8). Pure. State: { [tableId]: { column, dir } }.
// A header click sorts ascending, a second descending, a third returns to the default order.
// Empty values sort last in both directions; rate pairs [k, n] sort by k / n (a pair with n = 0
// has no value, so it is empty); lists by joined text.
const EMPTY = new Set(['', '—', 'Unassigned']);
const isPair = (v) => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number');
const isEmpty = (v) => v === null || v === undefined || EMPTY.has(v)
  || (Array.isArray(v) && v.length === 0) || (isPair(v) && v[1] === 0);

const keyOf = (v) => {
  if (isPair(v)) return v[0] / v[1];
  if (Array.isArray(v)) return v.join(', ');
  return v;
};

const compare = (a, b) => {
  const x = keyOf(a);
  const y = keyOf(b);
  if (typeof x === 'number' && typeof y === 'number') return x - y;
  return String(x).localeCompare(String(y), 'en', { numeric: true });
};

const fieldOf = (row, column) => row[column];

// valueOf(row, column) → the value to sort by (default: the row's field).
export const sortRows = (rows, sort, valueOf = fieldOf) => {
  if (!sort?.column) return rows;
  const sign = sort.dir === 'desc' ? -1 : 1;
  return [...rows].sort((r1, r2) => {
    const a = valueOf(r1, sort.column);
    const b = valueOf(r2, sort.column);
    if (isEmpty(a) || isEmpty(b)) return Number(isEmpty(a)) - Number(isEmpty(b));
    return sign * compare(a, b);
  });
};

const NEXT = { asc: 'desc', desc: undefined };

export const nextSort = (state, tableId, column) => {
  const current = state[tableId];
  const dir = current?.column === column ? NEXT[current.dir] : 'asc';
  return { ...state, [tableId]: dir ? { column, dir } : {} };
};

export const ariaSort = (sort, column) => {
  if (sort?.column !== column) return 'none';
  return sort.dir === 'desc' ? 'descending' : 'ascending';
};

// URL: <table>.<column>:<dir>;… (kept in the page's `ts` parameter).
export const toSortQuery = (state) => Object.entries(state)
  .filter(([, s]) => s.column)
  .map(([table, s]) => `${table}.${s.column}:${s.dir}`).join(';');

const PART = /^([a-z][a-z0-9-]*)\.([a-zA-Z][a-zA-Z0-9]*):(asc|desc)$/;

export const fromSortQuery = (query) => String(query ?? '').split(';').filter(Boolean).reduce((state, part) => {
  const match = PART.exec(part);
  return match ? { ...state, [match[1]]: { column: match[2], dir: match[3] } } : state;
}, {});
