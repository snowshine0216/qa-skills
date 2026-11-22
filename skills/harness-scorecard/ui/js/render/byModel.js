// "By model" per skill (SPEC-stage-2-receipts §5.2): success rate, cost and tokens per success,
// one row per model group from three /api/breakdown?dim=model calls. Pure HTML builders.
import { esc } from '../format.js';
import { COST_SKILLS, SUCCESS_METRIC, cellHtml, cellOf, skillLabel } from './cost.js';
import { ratioFacts } from './result.js';

const PARTS = ['success', 'cost', 'tokens'];
export const TOO_FEW_TEXT = 'too few runs (<5)';

export const modelMetricIds = (key) => ({ success: SUCCESS_METRIC[key], cost: `cost.per-success:${key}`, tokens: `tokens.per-success:${key}` });

// A skill key from the URL, or the first scorecard skill with cost columns.
export const validSkill = (key) => (SUCCESS_METRIC[key] ? key : 'areview');

export const skillOptions = () => COST_SKILLS.filter((s) => s.success).map((s) => `<option value="${esc(s.key)}">${esc(s.label)}</option>`).join('');

// groups: { success, cost, tokens } → [{ key, success, cost, tokens, tooFew }], success order first.
// A row is too few only when every group it has is; each cell keeps its own flag.
export const modelRows = (groups) => {
  const keys = [...new Set(PARTS.flatMap((p) => (groups[p] ?? []).map((g) => g.key)))];
  return keys.map((key) => {
    const cells = Object.fromEntries(PARTS.map((p) => [p, (groups[p] ?? []).find((g) => g.key === key) ?? null]));
    const present = PARTS.map((p) => cells[p]).filter(Boolean);
    return { key, ...cells, tooFew: present.every((g) => g.tooFew === true) };
  });
};

const valueCell = (group, rowTooFew) => {
  if (!group) return '<td><span class="note">—</span></td>';
  const r = group.result;
  const html = cellHtml(cellOf(r, { title: r.kind === 'ratio' ? ratioFacts(r) : '' }));
  const mutedCell = group.tooFew && !rowTooFew;
  return `<td${mutedCell ? ` class="muted" title="${esc(TOO_FEW_TEXT)}"` : ''}>${html}</td>`;
};

const modelName = (key) => (key === '—' ? '<span class="note">(unknown)</span>' : esc(key));

const row = (r) => `<tr${r.tooFew ? ' class="too-few"' : ''}>
    <th scope="row">${modelName(r.key)}${r.tooFew ? `<br><span class="note">${esc(TOO_FEW_TEXT)}</span>` : ''}</th>
    ${PARTS.map((p) => valueCell(r[p], r.tooFew)).join('')}
  </tr>`;

export const renderByModel = (key, rows) => {
  if (!rows.length) return `<p class="empty" role="status">No ${esc(skillLabel(key))} runs to split by model in this range.</p>`;
  return `<div class="table-scroll"><table class="models">
    <caption>${esc(skillLabel(key))} by model · success = ${esc(SUCCESS_METRIC[key])} · cost and tokens count settled runs since receipts began · muted rows have fewer than 5 settled runs</caption>
    <thead><tr><th scope="col">Model</th><th scope="col">Success rate</th><th scope="col">Cost / success</th><th scope="col">Tokens / success</th></tr></thead>
    <tbody>${rows.map(row).join('')}</tbody></table></div>`;
};
