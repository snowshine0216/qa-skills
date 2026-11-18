// Page state ↔ per-table filters and sorts (SPEC-nft-authentic §4.8). Pure. The page keeps them as
// two strings in its URL state: tf (filters) and ts (sorts); each change returns a state patch.
import { clearTable, fromQuery, setFilter, toQuery } from './render/tableFilters.js';
import { fromSortQuery, nextSort, toSortQuery } from './render/tableSort.js';

export const tablesOf = (state) => ({ filters: fromQuery(state.tf), sorts: fromSortQuery(state.ts) });

export const filterPatch = (state, tableId, column, value) => ({ tf: toQuery(setFilter(fromQuery(state.tf), tableId, column, value)) });

export const clearPatch = (state, tableId) => ({ tf: toQuery(clearTable(fromQuery(state.tf), tableId)) });

export const sortPatch = (state, tableId, column) => ({ ts: toSortQuery(nextSort(fromSortQuery(state.ts), tableId, column)) });
