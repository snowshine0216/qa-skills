// Control-bar fragments: freshness line and active filter chips.
import { esc } from '../format.js';
import { DIM_LABELS } from './breakdown.js';

const labelOf = (dim) => DIM_LABELS[dim] ?? (dim === 'platformVersion' ? 'Platform version' : dim);

const local = (iso) => (iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso)) : null);

export const renderFreshness = (freshness) => {
  const asOf = local(freshness?.asOf)
  return asOf
    ? `<span>Data as of <b>${esc(asOf)}</b> (Asia/Shanghai) · refreshes at 09:00 and 15:00 when the schedule is installed, or now with Refresh</span>`
    : '<span>Nothing collected yet — press Refresh to read ~/Work/qa-runs</span>';
};

export const renderChips = (filter, dimFilters) => {
  const range = filter.from || filter.to ? `<span>Showing ${esc(filter.from ?? 'start')} → ${esc(filter.to ?? 'today')}</span>` : '<span>Showing all data</span>';
  const chips = dimFilters
    .map(({ dim, value }) => `<button type="button" class="chip-filter" data-clear-dim="${esc(dim)}" aria-label="Remove filter ${esc(labelOf(dim))} ${esc(value)}">${esc(labelOf(dim))}: ${esc(value)} ✕</button>`)
    .join('');
  const clearAll = dimFilters.length > 1 ? '<button type="button" class="chip-filter" data-clear-dim="*">Clear all</button>' : '';
  return `${range}${chips}${clearAll}`;
};
