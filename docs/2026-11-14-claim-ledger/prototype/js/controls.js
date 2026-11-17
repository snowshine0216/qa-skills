// Time span (presets + custom From/To), feature chips and Refresh now. The span and filters live
// in the URL query (?from=&to=&feature=), so they survive tab switches, reloads and shared links.
import { esc } from './format.js';

export const AS_OF = '2026-11-16';
export const CUTOFF = '2026-10-01';
const PRESETS = [['7d', '7 days', 6], ['30d', '30 days', 29], ['all', 'Since cutoff', null]];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const minusDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
const presetSpan = (back) => ({ from: back === null ? CUTOFF : minusDays(AS_OF, back), to: AS_OF });
const presetOf = ({ from, to }) => PRESETS.find(([, , back]) => { const s = presetSpan(back); return s.from === from && s.to === to; })?.[0] ?? 'custom';

// → an error message, or '' when the span is valid.
export const spanError = ({ from, to }) => {
  if (!ISO.test(from) || !ISO.test(to)) return 'Use YYYY-MM-DD.';
  if (from > to) return 'From must be on or before To.';
  if (from < CUTOFF || to > AS_OF) return `Dates run from ${CUTOFF} to ${AS_OF}.`;
  return '';
};

export const stateFromUrl = (search) => {
  const q = new URLSearchParams(search);
  const span = { from: q.get('from') ?? presetSpan(29).from, to: q.get('to') ?? AS_OF };
  const valid = spanError(span) ? presetSpan(29) : span;
  return { ...valid, features: q.getAll('feature'), error: '', refreshing: false, refreshedAt: `${AS_OF} 17:37` };
};

export const urlFromState = (state, hash) => {
  const q = new URLSearchParams([['from', state.from], ['to', state.to], ...state.features.map((f) => ['feature', f])]);
  return `?${q}${hash}`;
};

export const applyPreset = (state, id) => ({ ...state, ...presetSpan(PRESETS.find(([p]) => p === id)[2]), error: '' });

export const applyCustom = (state, from, to) => {
  const error = spanError({ from, to });
  return error ? { ...state, error } : { ...state, from, to, error: '' };
};

export const renderControls = (state) => {
  const active = presetOf(state);
  document.getElementById('range-buttons').innerHTML = [...PRESETS.map(([id, label]) => [id, label]), ['custom', 'Custom']]
    .map(([id, label]) => `<button type="button" class="bar-button" data-range="${id}" aria-pressed="${active === id}">${label}</button>`)
    .join('');
  const from = document.getElementById('range-from');
  const to = document.getElementById('range-to');
  if (document.activeElement !== from) from.value = state.from;
  if (document.activeElement !== to) to.value = state.to;
  document.getElementById('range-error').textContent = state.error;
  const refresh = document.getElementById('refresh-now');
  refresh.disabled = state.refreshing;
  refresh.textContent = state.refreshing ? 'Collecting…' : 'Refresh now';
  document.getElementById('freshness-text').textContent = state.refreshing
    ? 'Collecting from every source…'
    : `Data as of ${state.refreshedAt} · scheduled collects 09:00 and 15:00`;
};

export const renderChips = (state) => {
  const chips = state.features.map(
    (key) => `<button type="button" class="chip-filter" data-remove-feature="${esc(key)}" aria-label="Remove filter feature ${esc(key)}">feature: ${esc(key)} ×</button>`,
  );
  document.getElementById('chips').innerHTML = chips.length
    ? `${chips.join('')}<span>Prototype: chips show the behaviour; sample numbers don’t recompute.</span>`
    : '<span>No filters. Use “Filter to this” in the New feature test By feature table.</span>';
};
