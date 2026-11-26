// Breakdown from /api/breakdown: one metric split by one dimension; rows can become filters.
import { esc } from '../format.js';
import { resultCell } from './result.js';
import { COST_SKILLS } from './cost.js';
import { TOO_FEW_TEXT } from './byModel.js';

const FILTERABLE = new Set(['project', 'view', 'job', 'model']);
export const DIM_LABELS = Object.freeze({
  project: 'Jira project', view: 'Jenkins view', job: 'Jenkins job', model: 'Model', week: 'Week starting',
  feature: 'Feature (Jira key)', pipeline: 'Pipeline', origin: 'Fix origin', 'platform-version': 'Platform version', attempt: 'Attempt',
});

const option = (id) => `<option value="${esc(id)}">${esc(id)}</option>`;
const skillOf = (id) => id.split(':')[1];

// Stage 1 metrics in one group, then one group per skill for the `<metric>:<skill>` cost ids.
export const metricOptions = (ids) => {
  const plain = ids.filter((id) => !id.includes(':'));
  const costGroups = COST_SKILLS
    .map((s) => ({ label: s.label, ids: ids.filter((id) => id.includes(':') && skillOf(id) === s.key) }))
    .filter((g) => g.ids.length);
  const other = ids.filter((id) => id.includes(':') && !COST_SKILLS.some((s) => s.key === skillOf(id)));
  return [
    `<optgroup label="Scorecard and guardrails">${plain.map(option).join('')}</optgroup>`,
    ...costGroups.map((g) => `<optgroup label="Cost · ${esc(g.label)}">${g.ids.map(option).join('')}</optgroup>`),
    ...(other.length ? [`<optgroup label="Other">${other.map(option).join('')}</optgroup>`] : []),
  ].join('');
};

const action = (dim, key) =>
  FILTERABLE.has(dim) && key !== '—'
    ? `<td><button type="button" class="row-action" data-filter-dim="${esc(dim)}" data-filter-value="${esc(key)}">Filter to this</button></td>`
    : '<td></td>';

const groupName = (g) => `${g.key === '—' ? '<span class="note">(unknown)</span>' : esc(g.key)}${g.tooFew ? `<br><span class="note">${esc(TOO_FEW_TEXT)}</span>` : ''}`;

export const renderBreakdown = ({ metric, dim, groups }) => {
  if (!groups.length) return '<p class="empty" role="status">Nothing to break down for this range and filters (or the metric’s source is not collected yet).</p>';
  const body = groups.map((g) => `<tr${g.tooFew ? ' class="too-few"' : ''}><th scope="row">${groupName(g)}</th><td class="cell-wide">${resultCell(g.result)}</td>${action(dim, g.key)}</tr>`).join('');
  return `<div class="table-scroll"><table>
    <caption>${esc(metric)} by ${esc(DIM_LABELS[dim].toLowerCase())} · ${groups.length} groups · ${dim === 'week' ? 'oldest first' : 'largest first'}</caption>
    <thead><tr><th scope="col">${esc(DIM_LABELS[dim])}</th><th scope="col">Value</th><th scope="col"><span class="visually-hidden">Action</span></th></tr></thead>
    <tbody>${body}</tbody></table></div>`;
};
