// New feature test → by feature (SPEC-by-function §6, SPEC-nft-authentic §4.7-4.8). Pure HTML from
// /api/features: the Jira columns, the per-feature metrics, AI-found real, Leaked and Escape recall,
// Customer escapes (escape.rate), with filters and sortable headers.
import { esc } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { chip } from './primitives.js';
import { evidenceButton } from './evidencePanel.js';
import { isNumeric, resultCell } from './result.js';
import { JIRA_COLUMNS, JIRA_FILTERS, jiraCells } from './tableCells.js';

const metricValue = (r) => (isNumeric(r) ? (r.kind === 'count' ? r.count : r.value) : null);

// [column key, header, metric id]
const METRICS = [
  ['planRecall', 'Plan recall', 'plan.coverage.recall'], ['runPrecision', 'Run precision', 'run.detection.precision'],
  ['authorMerged', 'Author merged', 'author.merged'], ['contractCoverage', 'Contract coverage', 'author.contract-coverage'],
];
const ESCAPE_METRICS = [['escapeRecall', 'Escape recall', 'escape.recall'], ['customerEscapes', 'Customer escapes', 'escape.rate']];
const COST_METRICS = [['spend', 'Spend', 'cost.total:new-feature-test'], ['activeTime', 'Active time', 'time.active-total:new-feature-test']];

const metricColumn = ([key, label, id]) => ({ key, label, sort: (f) => metricValue(f.metrics[id]) });

const COLUMNS = [
  { key: 'key', label: 'Feature' }, ...JIRA_COLUMNS, ...METRICS.map(metricColumn),
  { key: 'aiFoundReal', label: 'AI-found real', cls: 'num' }, { key: 'leaked', label: 'Leaked', cls: 'num' },
  ...ESCAPE_METRICS.map(metricColumn), ...COST_METRICS.map(metricColumn), { key: 'models', label: 'Models' },
];

const isKey = (f) => !f.key.startsWith('(');
const keyCell = (f) => `<th scope="row" class="mono">${esc(f.key)}${isKey(f) ? `<br><button type="button" class="link-button" data-filter-dim="feature" data-filter-value="${esc(f.key)}">Filter to this</button>` : ''}</th>`;

const metricCell = (f) => ([, , id]) => `<td>${resultCell(f.metrics[id])}</td>`;
const planCell = (f) => `<td>${resultCell(f.metrics['plan.coverage.recall'])}${f.freezeProvenance === 'rebuilt-from-transcript' ? ` ${chip('rebuilt', 'block')}` : ''}</td>`;
const count = (n, tone = '') => `<td class="num${n && tone ? ` ${tone}` : ''}">${n === null || n === undefined ? '<span class="muted">—</span>' : n}</td>`;
// The Leaked count opens a list of the leaked defects, each with its Evidence button.
const leakedItem = ({ key, counted }) => `<li><span class="mono">${esc(key)}</span> ${evidenceButton(`defect:${key}`, key)}${counted ? '' : ' <span class="stage-tag">Won\'t Fix, not counted</span>'}</li>`;
const leakedCell = (f) => (f.leakedKeys?.length
  ? `<td class="num tone-text-fail"><details class="leaked-list"><summary>${f.leaked}</summary><ul>${f.leakedKeys.map(leakedItem).join('')}</ul></details></td>`
  : count(f.leaked, 'tone-text-fail'));
const models = (f) => `<td>${f.models.length ? f.models.map((m) => `<span class="chip chip-model">${esc(m)}</span>`).join(' ') : '<span class="note">—</span>'}</td>`;

const featureRow = (f) => `<tr class="${isKey(f) ? '' : 'no-key'}">${keyCell(f)}${jiraCells(f)}
    ${planCell(f)}${METRICS.slice(1).map(metricCell(f)).join('')}${count(f.aiFoundReal)}${leakedCell(f)}
    ${ESCAPE_METRICS.map(metricCell(f)).join('')}${COST_METRICS.map(metricCell(f)).join('')}${models(f)}</tr>`;

export const featureSection = (body, tables) => `
  <section class="section" aria-labelledby="h-by-feature">
    <div class="section-head"><h2 id="h-by-feature">By feature</h2>
      <p>Feature = the Jira key (plan, run and author key; defect feature links). AI-found real, Leaked and Escape recall count the defects whose escape feature it is; Customer escapes are confirmed escapes a customer reported. “Filter to this” applies it to every tab.</p></div>
    ${dataTable({ id: 'features', labelledBy: 'h-by-feature', tableClass: 'feature-table', columns: COLUMNS, filterColumns: JIRA_FILTERS, rows: body.features, view: tableView(tables, 'features'), rowHtml: featureRow, empty: 'No new-feature work in this span.' })}
  </section>`;
