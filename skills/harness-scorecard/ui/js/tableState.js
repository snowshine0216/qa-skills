// Page state ↔ per-table filters, sorts and pages (SPEC-nft-authentic §4.8, SPEC-data-accuracy
// §4.6). Pure. The page keeps them as three strings in its URL state: tf (filters), ts (sorts) and
// tp (pages); each change returns a state patch. A filter, clear or sort change returns that table
// to page 1.
import { clearTable, fromQuery, setFilter, toQuery } from './render/tableFilters.js';
import { fromSortQuery, nextSort, toSortQuery } from './render/tableSort.js';

// URL: <table>:<page>,… with page 1 omitted.
const PAGE_PART = /^([a-z][a-z0-9-]*):([1-9]\d*)$/;

export const fromPageQuery = (query) => String(query ?? '').split(',').filter(Boolean).reduce((pages, part) => {
  const match = PAGE_PART.exec(part);
  return match && Number(match[2]) > 1 ? { ...pages, [match[1]]: Number(match[2]) } : pages;
}, {});

export const toPageQuery = (pages) => Object.entries(pages)
  .filter(([, n]) => Number.isInteger(n) && n > 1)
  .map(([table, n]) => `${table}:${n}`).join(',');

const withPage = (state, tableId, page) => toPageQuery({ ...fromPageQuery(state.tp), [tableId]: page });

export const tablesOf = (state) => ({ filters: fromQuery(state.tf), sorts: fromSortQuery(state.ts), pages: fromPageQuery(state.tp) });

export const pagePatch = (state, tableId, page) => ({ tp: withPage(state, tableId, Number.isFinite(page) ? Math.trunc(page) : 1) });

export const filterPatch = (state, tableId, column, value) => ({ tf: toQuery(setFilter(fromQuery(state.tf), tableId, column, value)), tp: withPage(state, tableId, 1) });

export const clearPatch = (state, tableId) => ({ tf: toQuery(clearTable(fromQuery(state.tf), tableId)), tp: withPage(state, tableId, 1) });

export const sortPatch = (state, tableId, column) => ({ ts: toSortQuery(nextSort(fromSortQuery(state.ts), tableId, column)), tp: withPage(state, tableId, 1) });
