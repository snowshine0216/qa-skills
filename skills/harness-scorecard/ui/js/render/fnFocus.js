// A section with focus metrics (SPEC areview-tab-disclosure D2): each focus metric shows its tile beside its
// pipeline → job → TC drill; the section's other metrics wait in one closed "More" fold, each a row that opens
// into the same tile and drill. Its lists (Defect filing) fold away too. Pure HTML.
import { esc } from '../format.js';
import { metricDrill } from './fnDrill.js';
import { compact, labelOf, tile } from './fnTile.js';

const isCount = (r) => r.kind === 'count';
const drillOf = (r, ctx) => metricDrill(r.metricId, ctx.drills?.[r.metricId], { count: isCount(r), failIndex: ctx.failIndex });
const focusRow = (fn, ctx) => (r) => `<div class="focus-row">${tile(fn, { cls: ' tile-focus' })(r)}<div class="focus-drill">${drillOf(r, ctx)}</div></div>`;

const moreRow = (fn, ctx) => (r) => `<details class="metric-row" data-fold="metric|${esc(r.metricId)}">
    <summary><span class="metric-row-name">${esc(labelOf(r))}</span><span class="metric-row-value">${compact(r)}</span></summary>
    ${focusRow(fn, ctx)(r)}</details>`;

const moreFold = (fn, ctx, key, rest) => `<details class="more-metrics" data-fold="more|${esc(key)}">
    <summary>${rest.length} more metric${rest.length === 1 ? '' : 's'} <span class="note">${esc(rest.map(labelOf).join(' · '))}</span></summary>
    <div class="metric-rows">${rest.map(moreRow(fn, ctx)).join('')}</div></details>`;

const listFold = (key, title, lists) => (lists ? `<details class="more-metrics" data-fold="lists|${esc(key)}"><summary>${esc(title)}</summary>${lists}</details>` : '');

/** s: a SECTIONS entry with `focus`; ctx: { byId, drills, failIndex }; lists: the section's list HTML. */
export const focusBody = (fn, s, ctx, lists) => {
  const pick = (ids) => ids.map((id) => ctx.byId.get(id)).filter(Boolean);
  const rest = pick(s.ids.filter((id) => !s.focus.includes(id)));
  return `<div class="focus-list">${pick(s.focus).map(focusRow(fn, ctx)).join('')}</div>
    ${rest.length ? moreFold(fn, ctx, s.title, rest) : ''}
    ${listFold(s.title, s.listsTitle ?? 'Lists', lists)}`;
};
