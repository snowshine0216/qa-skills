// Feature delivery, T4 (SPEC-feature-delivery §5, §6): the tile values of rework.by-fixer and moss.wasted,
// and the feature table's compact fixer split. T5: the tile value of moss.close-reason. T6: customer.by-feature.
// Pure HTML from /api/delivery results and feature lines.
import { esc, pct, plural, share } from '../format.js';
import { partialBadge } from './result.js';

// One line per class that has a defect: its name, count, share of the Done defects and a bar.
const fixerLine = (total) => (c) => `<li><span class="fixer-name">${esc(c.label)}</span> <b>${esc(c.count)}</b> <span class="note">${esc(pct(share(c.count, total)))}</span>
    <span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${share(c.count, total) * 100}%"></span></span></li>`;

export const fixerCell = (r) => {
  const shown = (r.byClass ?? []).filter((c) => c.count > 0);
  const pending = r.pending ? ` · ${r.pending} unresolved` : '';
  const list = shown.length ? `<ul class="fixer-split" aria-label="Who fixed the rework">${shown.map(fixerLine(r.count)).join('')}</ul>` : '';
  return `<span class="note">${esc(`${r.count} resolved Done${pending}`)}</span> ${partialBadge(r)}${list}`;
};

export const wastedCell = (r) => {
  const pending = r.pending ? ` · ${r.pending} pending (defect unresolved)` : '';
  return `<b>${esc(r.k)}</b> <span class="note">${esc(`of ${plural(r.n, 'MOSS PR')} · ${pct(r.value ?? 0)} on defects not resolved Done${pending}`)}</span> ${partialBadge(r)}`;
};

// moss.close-reason (T5): one line per code that has a PR, then the PRs still asked in Needs your input.
const reasonLine = (c) => `<li><span class="fixer-name">${esc(c.label)}</span> <b>${esc(c.count)}</b></li>`;
const askedLine = (pending) => (pending ? `<li><span class="fixer-name">asked</span> <b>${esc(pending)}</b> <span class="note">in Needs your input</span></li>` : '');

export const closeReasonCell = (r) => {
  const shown = (r.byCode ?? []).filter((c) => c.count > 0);
  const total = (r.count ?? 0) + (r.pending ?? 0);
  const list = shown.length || r.pending ? `<ul class="close-reasons" aria-label="Why MOSS PRs were closed">${shown.map(reasonLine).join('')}${askedLine(r.pending)}</ul>` : '';
  return `<span class="note">${esc(plural(total, 'closed MOSS PR'))}</span> ${partialBadge(r)}${list}`;
};

// customer.by-feature (T6): mapped and not mapped, then how many each method mapped.
export const customerCell = (r) => {
  const methods = Object.entries(r.byMethod ?? {}).map(([method, count]) => `${method} ${count}`).join(' · ');
  return `<b>${esc(r.count)}</b> <span class="note">${esc(`mapped · ${r.notMapped ?? 0} not mapped`)}</span> ${partialBadge(r)}${methods ? `<span class="note delivery-methods">${esc(methods)}</span>` : ''}`;
};

// Feature table: "MOSS 5 · hand 1" (both hand classes together), the full split in the title.
const SHORT = Object.freeze({ moss: 'MOSS', 'hand-moss-closed': 'hand', 'hand-no-moss': 'hand', both: 'both', 'no-pr': 'no PR' });
const compact = (fixers) => [...fixers.reduce((m, c) => m.set(SHORT[c.code] ?? c.code, (m.get(SHORT[c.code] ?? c.code) ?? 0) + c.count), new Map())]
  .map(([name, count]) => `${name} ${count}`).join(' · ');

export const fixersCell = (fixers, dash) => {
  if (!fixers?.length) return `<td>${dash}</td>`;
  const full = fixers.map((c) => `${c.label} ${c.count}`).join(' · ');
  return `<td class="delivery-fixers" title="${esc(full)}">${esc(compact(fixers))}</td>`;
};
