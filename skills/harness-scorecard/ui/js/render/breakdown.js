// Breakdown from /api/breakdown: one metric split by one dimension; rows can become filters.
import { esc } from '../format.js';
import { resultCell } from './result.js';

const FILTERABLE = new Set(['project', 'view', 'job', 'model']);
export const DIM_LABELS = Object.freeze({ project: 'Jira project', view: 'Jenkins view', job: 'Jenkins job', model: 'Model', week: 'Week starting' });

const action = (dim, key) =>
  FILTERABLE.has(dim) && key !== '—'
    ? `<td><button type="button" class="row-action" data-filter-dim="${esc(dim)}" data-filter-value="${esc(key)}">Filter to this</button></td>`
    : '<td></td>';

export const renderBreakdown = ({ metric, dim, groups }) => {
  if (!groups.length) return '<p class="empty" role="status">Nothing to break down for this range and filters (or the metric’s source is not collected yet).</p>';
  const body = groups.map((g) => `<tr><th scope="row">${g.key === '—' ? '<span class="note">(unknown)</span>' : esc(g.key)}</th><td class="cell-wide">${resultCell(g.result)}</td>${action(dim, g.key)}</tr>`).join('');
  return `<div class="table-scroll"><table>
    <caption>${esc(metric)} by ${esc(DIM_LABELS[dim].toLowerCase())} · ${groups.length} groups · ${dim === 'week' ? 'oldest first' : 'largest first'}</caption>
    <thead><tr><th scope="col">${esc(DIM_LABELS[dim])}</th><th scope="col">Value</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
};
