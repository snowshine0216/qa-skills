// Breakdown: one metric split by one dimension. Each row can become a dashboard-wide filter.
import { ciLabel, esc, pct } from '../format.js';
import { DIM_LABELS } from '../model/aggregate.js';
import { ciStrip } from './primitives.js';

const FILTERABLE = new Set(['project', 'view', 'job', 'model']);

const valueCells = (stat, max) => {
  if (stat.kind === 'count') {
    return `<td class="cell-wide"><span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${(stat.count / max) * 100}%"></span></span></td>
            <td class="num"><b>${stat.count}</b></td>`;
  }
  if (!stat.r) return `<td><span class="note">unavailable</span></td><td class="num">0 / 0</td>`;
  return `<td class="cell-wide">${ciStrip(stat.r)}<span class="note">${ciLabel(stat.r)}</span></td>
          <td class="num"><b>${pct(stat.r.value)}</b> <span class="note">${stat.k} / ${stat.n}${stat.pending ? ` · ${stat.pending} pending` : ''}</span></td>`;
};

const actionCell = (dim, key) =>
  FILTERABLE.has(dim) && key !== '—'
    ? `<td><button type="button" class="row-action" data-filter-dim="${esc(dim)}" data-filter-value="${esc(key)}">Filter to this</button></td>`
    : '<td></td>';

export const renderBreakdown = (metric, dim, rows) => {
  if (!rows.length) return '<p class="empty" role="status">Nothing to break down for this range and filters.</p>';
  const max = Math.max(1, ...rows.map((r) => (r.stat.kind === 'count' ? r.stat.count : 0)));
  const body = rows
    .map((row) => `<tr><th scope="row">${esc(row.key)}</th>${valueCells(row.stat, max)}${actionCell(dim, row.key)}</tr>`)
    .join('');
  return `<div class="table-scroll"><table>
    <caption>${esc(metric.title)} by ${esc(DIM_LABELS[dim].toLowerCase())} · ${rows.length} groups · ${dim === 'week' ? 'oldest first' : 'largest first'}</caption>
    <thead><tr><th scope="col">${esc(DIM_LABELS[dim])}</th><th scope="col">${metric.kind === 'count' ? 'Share' : '95% interval'}</th><th scope="col" class="num">${metric.kind === 'count' ? 'Count' : 'Rate'}</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
};
