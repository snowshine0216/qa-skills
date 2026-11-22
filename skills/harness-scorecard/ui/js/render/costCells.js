// Cells shared by Cost by step and the per-run cost panel (SPEC-verify-areview-cost §3, D1). Pure
// HTML. A priced USD says so, with the rate table date in its tooltip; an unknown USD reads
// "unknown", never $0. Zero or unmeasured time reads as a dash.
import { compactCount, duration, esc, usd } from '../format.js';

const DASH = '<span class="muted">—</span>';

export const pricedChip = (rateAsOf) => `<span class="chip chip-priced" title="${esc(`Priced: tokens × the repo rate table as of ${rateAsOf ?? 'an unknown date'}, not reported by the runtime`)}">priced</span>`;

// sources: the usdSource values behind the figure ('priced', 'reported').
export const usdText = (amount, sources, rateAsOf) => {
  if (amount === null || amount === undefined) return '<span class="note" title="A model has no price, or the usage could not be read">unknown</span>';
  return `${esc(usd(amount))}${sources.includes('priced') ? ` ${pricedChip(rateAsOf)}` : ''}`;
};

export const tokensText = (n) => (n === null || n === undefined ? DASH : esc(compactCount(n)));
export const msText = (ms) => (!ms ? DASH : esc(duration(ms)));

export const STEPS_FROM = Object.freeze({ 'cost-report': 'cost report', trace: 'trace', none: 'not recorded' });
