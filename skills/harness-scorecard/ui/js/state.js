// Pure UI state: time-span presets, dimension filters, URL <-> state.
export const PRESETS = Object.freeze([
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: 'all', label: 'All data' },
  { id: 'custom', label: 'Custom' },
]);

export const DIM_FILTERS = Object.freeze(['project', 'view', 'job', 'model', 'feature', 'platformVersion']);

export const DEFAULT_STATE = Object.freeze({
  range: 'all', from: '', to: '', project: '', view: '', job: '', model: '', feature: '', platformVersion: '',
  bdMetric: 'areview.coverage', bdDim: 'view', bmSkill: 'areview', ddQuery: '',
  // Per-table filters and sorts (SPEC-nft-authentic §4.8): render/tableFilters.js and tableSort.js;
  // per-table pages (SPEC-data-accuracy §4.6): tableState.js.
  tf: '', ts: '', tp: '',
  // The Feature delivery tab's release (SPEC-feature-delivery §6); '' = the newest tracked release.
  release: '',
});

export const todayShanghai = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());

const addDays = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
const isIso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '');

// → { filter: { from?, to?, ...dims }, error }
const spanFilter = (state, today) => {
  const dims = Object.fromEntries(DIM_FILTERS.filter((d) => state[d]).map((d) => [d, state[d]]));
  const preset = PRESETS.find((p) => p.id === state.range) ?? PRESETS[2];
  if (preset.days) return { filter: { ...dims, from: addDays(today, -(preset.days - 1)), to: today }, error: '' };
  if (preset.id !== 'custom') return { filter: dims, error: '' };
  if (state.from && !isIso(state.from)) return { filter: dims, error: '“From” is not a date.' };
  if (state.to && !isIso(state.to)) return { filter: dims, error: '“To” is not a date.' };
  if (state.from && state.to && state.from > state.to) return { filter: dims, error: '“From” is after “To”.' };
  return { filter: { ...dims, ...(state.from ? { from: state.from } : {}), ...(state.to ? { to: state.to } : {}) }, error: '' };
};

// The chosen release rides along (the delivery API and its units read it; other routes never send it).
export const filterFromState = (state, today = todayShanghai()) => {
  const result = spanFilter(state, today);
  return state.release ? { ...result, filter: { ...result.filter, release: state.release } } : result;
};

// A span or dimension-filter change sends every table back to page 1 (SPEC-data-accuracy §4.6):
// the rows under a page number have changed. → the patch, with tp cleared when that happens.
const GLOBAL_KEYS = Object.freeze(['range', 'from', 'to', 'release', ...DIM_FILTERS]);
export const withPageReset = (state, patch) =>
  (GLOBAL_KEYS.some((k) => Object.hasOwn(patch, k) && patch[k] !== state[k]) ? { ...patch, tp: '' } : patch);

export const activeDimFilters = (state) => DIM_FILTERS.filter((d) => state[d]).map((d) => ({ dim: d, value: state[d] }));

export const stateFromSearch = (search) => {
  const params = new URLSearchParams(search);
  return Object.freeze(Object.fromEntries(Object.keys(DEFAULT_STATE).map((k) => [k, params.get(k) ?? DEFAULT_STATE[k]])));
};

export const searchFromState = (state) => {
  const params = new URLSearchParams();
  Object.entries(state).forEach(([k, v]) => v !== DEFAULT_STATE[k] && k !== 'ddQuery' && params.set(k, v));
  const text = params.toString();
  return text ? `?${text}` : '';
};

// The page URL: span and filters in the query, the open tab in the hash (SPEC-by-function §1).
export const urlFor = (pathname, state, hash = '') => `${pathname}${searchFromState(state)}${hash}`;
