// Control-bar fragments: freshness line, range summary and active filter chips.
import { esc } from '../format.js';
import { DIM_LABELS } from '../model/aggregate.js';

export const renderFreshness = (refresh) =>
  `<span>Data as of <b>${esc(refresh.asOf)}</b> (${esc(refresh.timezone)}) · refreshes ${esc(refresh.schedule)}</span>`;

export const renderChips = (range, filters) => {
  const rangeText = `<span>Showing ${esc(range.from)} → ${esc(range.to)}</span>`;
  const chips = filters
    .map(
      ({ dim, value }) =>
        `<button type="button" class="chip-filter" data-clear-dim="${esc(dim)}" aria-label="Remove filter ${esc(DIM_LABELS[dim])} ${esc(value)}">${esc(DIM_LABELS[dim])}: ${esc(value)} ✕</button>`,
    )
    .join('');
  const clearAll = filters.length > 1 ? '<button type="button" class="chip-filter" data-clear-dim="*">Clear all</button>' : '';
  return `${rangeText}${chips}${clearAll}`;
};
