// Pure filter state: time range presets, dimension filters, URL <-> state.
import { addDays, isIsoDate, maxDate } from '../data/dates.js';
import { CUTOFF, SNAPSHOT_DATE } from '../data/catalog.js';

export const PRESETS = Object.freeze([
  { id: '7d', label: 'Last 7 days', days: 7 },
  { id: '30d', label: 'Last 30 days', days: 30 },
  { id: 'all', label: 'Since cutoff' },
  { id: 'custom', label: 'Custom' },
]);

export const DIM_FILTERS = Object.freeze(['project', 'view', 'job', 'model']);
const TABS = ['all', 'pipeline', 'skill'];

export const DEFAULT_STATE = Object.freeze({
  tab: 'all', range: 'all', from: CUTOFF, to: SNAPSHOT_DATE,
  project: '', view: '', job: '', model: '',
  bdMetric: 'ai-verified', bdDim: 'project', ddTone: 'all', ddQuery: '',
});

const presetRange = (preset) =>
  preset.days ? { from: maxDate(CUTOFF, addDays(SNAPSHOT_DATE, -(preset.days - 1))), to: SNAPSHOT_DATE } : { from: CUTOFF, to: SNAPSHOT_DATE };

// Returns { from, to, error }. A bad custom range keeps the full window and explains why.
export const resolveRange = (state) => {
  const preset = PRESETS.find((p) => p.id === state.range) ?? PRESETS[2];
  if (preset.id !== 'custom') return { ...presetRange(preset), error: '' };
  if (!isIsoDate(state.from) || !isIsoDate(state.to)) return { ...presetRange(PRESETS[2]), error: 'Enter both dates.' };
  if (state.from > state.to) return { ...presetRange(PRESETS[2]), error: '“From” is after “To”.' };
  if (state.from < CUTOFF || state.to > SNAPSHOT_DATE) {
    return { ...presetRange(PRESETS[2]), error: `Data exists from ${CUTOFF} to ${SNAPSHOT_DATE}.` };
  }
  return { from: state.from, to: state.to, error: '' };
};

const matches = (row, state, range) =>
  row.date >= range.from && row.date <= range.to && DIM_FILTERS.every((dim) => !state[dim] || row[dim] === state[dim]);

export const filterLedger = (ledger, state, range) => ({
  tcs: ledger.tcs.filter((row) => matches(row, state, range)),
  lanes: Object.fromEntries(Object.entries(ledger.lanes).map(([lane, rows]) => [lane, rows.filter((row) => matches(row, state, range))])),
  health: ledger.health.filter((row) => matches(row, { ...state, project: '', job: '', model: '' }, range)),
});

export const activeDimFilters = (state) => DIM_FILTERS.filter((dim) => state[dim]).map((dim) => ({ dim, value: state[dim] }));

export const stateFromSearch = (search) => {
  const params = new URLSearchParams(search);
  const read = (key) => params.get(key) ?? DEFAULT_STATE[key];
  const tab = TABS.includes(read('tab')) ? read('tab') : 'all';
  return Object.freeze(Object.fromEntries(Object.keys(DEFAULT_STATE).map((key) => [key, key === 'tab' ? tab : read(key)])));
};

export const searchFromState = (state) => {
  const params = new URLSearchParams();
  Object.entries(state).forEach(([key, value]) => {
    if (value !== DEFAULT_STATE[key] && key !== 'ddQuery') params.set(key, value);
  });
  const text = params.toString();
  return text ? `?${text}` : '';
};
