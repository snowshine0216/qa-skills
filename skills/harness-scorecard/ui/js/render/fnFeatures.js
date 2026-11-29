// New feature test → by feature (SPEC-by-function §6, SPEC-nft-authentic §4.7-4.8). Pure HTML from
// /api/features: the Jira columns, the per-feature metrics, AI-found real, Leaked and Escape recall,
// Customer escapes (escape.rate), per-skill cost with an All features row, with filters and sortable
// headers. A feature with rounds (featureRounds) opens them under its row (fnFeatureDetail.js, SPEC-nft-tab-layout L4).
// Stage and Last activity (featureStage.js, SPEC-nft-feature-stage): work still in review shows where it stands.
import { esc, usd } from '../format.js';
import { dataTable, tableView } from './dataTable.js';
import { detailRow, pickControl, roundsControls, roundsFallback, withRounds } from './fnFeatureDetail.js';
import { chip } from './primitives.js';
import { evidenceButton } from './evidencePanel.js';
import { pendingCostTitle, pendingTimeTitle, stageCell, stageOrder } from './featureStage.js';
import { isNumeric, resultCell } from './result.js';
import { JIRA_COLUMNS, JIRA_FILTERS, jiraCells } from './tableCells.js';

const metricValue = (r) => (isNumeric(r) ? (r.kind === 'count' ? r.count : r.value) : null);

// [column key, header, metric id]
const METRICS = [
  ['planRecall', 'Plan recall', 'plan.coverage.recall'], ['runPrecision', 'Run precision', 'run.detection.precision'],
  ['authorMerged', 'Author merged', 'author.merged'], ['contractCoverage', 'Contract coverage', 'author.contract-coverage'],
];
const ESCAPE_METRICS = [['escapeRecall', 'Escape recall', 'escape.recall'], ['customerEscapes', 'Customer escapes', 'escape.rate']];
const COST_METRICS = [['activeTime', 'AI time', 'time.active-total:new-feature-test']];
// [column key, header, cost field] (SPEC-unit-details §2.8): per-skill cost and the total.
const COST_CELLS = [['planCost', 'Plan cost', 'qa-test-plan'], ['runCost', 'Run cost', 'qa-test-run'], ['authorCost', 'Author cost', 'qa-wdio-author'], ['totalCost', 'Total cost', 'total']];
const costOf = (f, field) => (field === 'total' ? f.cost?.total : f.cost?.skills?.[field]) ?? null;
const costColumn = ([key, label, field]) => ({ key, label, cls: 'num', sort: (f) => costOf(f, field)?.usd ?? null });

const metricColumn = ([key, label, id]) => ({ key, label, sort: (f) => metricValue(f.metrics?.[id]) });

// The appended rounds-only "No feature" row has no sortable key: an empty value sorts last in both directions,
// so it stays last under any sort, as the no-feature row always has (its other cells are empty too).
const keySort = (f) => (f.roundsOnly && f.noKey ? null : f.key);

const COLUMNS = [
  { key: 'key', label: 'Feature', sort: keySort }, ...JIRA_COLUMNS,
  { key: 'stage', label: 'Stage', sort: stageOrder }, { key: 'lastActivity', label: 'Last activity', cls: 'num' }, ...METRICS.map(metricColumn),
  { key: 'aiFoundReal', label: 'AI-found real', cls: 'num' }, { key: 'leaked', label: 'Leaked', cls: 'num' },
  ...ESCAPE_METRICS.map(metricColumn), ...COST_CELLS.map(costColumn), ...COST_METRICS.map(metricColumn), { key: 'models', label: 'Models' },
];

const isKey = (f) => !f.noKey && !f.key.startsWith('(');
const keyText = (f) => (f.rounds ? pickControl(f.rounds, f.key) : esc(f.key));
const keyCell = (f) => `<th scope="row" class="mono">${keyText(f)}${isKey(f) ? `<br><button type="button" class="link-button" data-filter-dim="feature" data-filter-value="${esc(f.key)}">Filter to this</button>` : ''}</th>`;

const metricCell = (f) => ([, , id]) => `<td>${resultCell(f.metrics[id])}</td>`;
const planCell = (f) => `<td>${resultCell(f.metrics['plan.coverage.recall'])}${f.freezeProvenance === 'rebuilt-from-transcript' ? ` ${chip('rebuilt', 'block')}` : ''}</td>`;
const count = (n, tone = '') => `<td class="num${n && tone ? ` ${tone}` : ''}">${n === null || n === undefined ? '<span class="muted">—</span>' : n}</td>`;
// The Leaked count opens a list of the leaked defects, each with its Evidence button.
const leakedItem = ({ key, counted }) => `<li><span class="mono">${esc(key)}</span> ${evidenceButton(`defect:${key}`, key)}${counted ? '' : ' <span class="stage-tag">Won\'t Fix, not counted</span>'}</li>`;
const leakedCell = (f) => (f.leakedKeys?.length
  ? `<td class="num tone-text-fail"><details class="leaked-list"><summary>${f.leaked}</summary><ul>${f.leakedKeys.map(leakedItem).join('')}</ul></details></td>`
  : count(f.leaked, 'tone-text-fail'));
const models = (f) => `<td>${f.models.length ? f.models.map((m) => `<span class="chip chip-model">${esc(m)}</span>`).join(' ') : '<span class="note">—</span>'}</td>`;

// A cost cell: reported USD, the record coverage when not every record has a cost, and "shared"
// when a record (a shared session) also paid for another feature (its full cost is shown in each).
const SHARED_TITLE = 'A record here (a shared session) also paid for another feature; its full cost is shown in each feature, and once in All features.';
const pendingCell = (title) => `<td class="num"><span class="stage-tag" title="${esc(title)}">pending</span></td>`;
const costCell = (c, pending = null) => {
  if ((!c || !c.n) && pending) return pendingCell(pending);
  if (!c || !c.n) return '<td class="num"><span class="muted">—</span></td>';
  const amount = c.usd === null ? '<span class="note">not reported</span>' : esc(usd(c.usd));
  const coverage = c.k < c.n ? `<br><span class="note">${esc(c.k)} / ${esc(c.n)} records</span>` : '';
  const shared = c.shared ? ` <span class="stage-tag" title="${esc(SHARED_TITLE)}">shared</span>` : '';
  return `<td class="num">${amount}${shared}${coverage}</td>`;
};
const costCells = (f) => COST_CELLS.map(([, , field]) => costCell(costOf(f, field), pendingCostTitle(f, field))).join('');
const timeCell = (f) => ([, , id]) => {
  const pending = pendingTimeTitle(f, f.metrics[id]);
  return pending ? pendingCell(pending) : metricCell(f)([null, null, id]);
};

const rowClass = (f) => [isKey(f) ? '' : 'no-key', f.rounds ? 'fr-row' : ''].filter(Boolean).join(' ');
const activityCell = (day) => (day ? `<td class="num feature-day">${esc(day)}</td>` : count(null));
const stageCells = (f) => `<td class="feature-stage">${stageCell(f.stage)}</td>${activityCell(f.lastActivity)}`;
const featureCells = (f) => `${jiraCells(f)}${stageCells(f)}
    ${planCell(f)}${METRICS.slice(1).map(metricCell(f)).join('')}${count(f.aiFoundReal)}${leakedCell(f)}
    ${ESCAPE_METRICS.map(metricCell(f)).join('')}${costCells(f)}${COST_METRICS.map(timeCell(f)).join('')}${models(f)}`;
// A rounds feature with no by-feature row: its key, then a dash in every other cell.
const dashCells = () => '<td><span class="muted">—</span></td>'.repeat(COLUMNS.length - 1);

// A row, then its rounds' detail row when it has rounds; dataTable sorts and pages the rows, so the pair stays together.
const featureRow = (f) => `<tr class="${rowClass(f)}">${keyCell(f)}${f.roundsOnly ? dashCells() : featureCells(f)}</tr>${f.rounds ? detailRow(f.rounds, COLUMNS.length) : ''}`;

// The All features row: cost only, each record once (equals the tab's Spend).
const LEADING_CELLS = 3 + JIRA_COLUMNS.length + METRICS.length + 2 + ESCAPE_METRICS.length;
const allRow = (all) => (all?.cost ? `<tfoot><tr class="feature-all"><th scope="row">All features</th>${'<td></td>'.repeat(LEADING_CELLS - 1)}${costCells(all)}${'<td></td>'.repeat(COST_METRICS.length + 1)}</tr></tfoot>` : '');
const withAllRow = (table, all) => table.replace('</table>', `${allRow(all)}</table>`);

const DESC = 'Feature = the Jira key (plan, run, explore and author key; defect feature links). Stage = where its newest plan, run and explore stand (a plan in owner review counts in no rate yet); newest activity first. AI-found real, Leaked and Escape recall count the defects whose escape feature it is; Customer escapes are confirmed escapes a customer reported. “Filter to this” applies it to every tab.';
const ROUNDS_DESC = ' A feature with qa-test-plan, qa-test-run, qa-test-explore or qa-wdio-author rounds (their task-metric records) opens them under its row.';

// body: /api/features; tables: the page's table state; rounds: /api/functions new-feature-test featureRounds (or none).
export const featureSection = (body, tables, rounds) => {
  const hasRounds = Boolean(rounds?.features?.length);
  return `
  <section class="section${hasRounds ? ' fr-section' : ''}" aria-labelledby="h-by-feature">
    <div class="section-head"><h2 id="h-by-feature">By feature</h2>
      <p>${esc(DESC)}${hasRounds ? esc(ROUNDS_DESC) : ''}</p></div>
    ${hasRounds ? roundsControls() : ''}
    ${withAllRow(dataTable({ id: 'features', labelledBy: 'h-by-feature', tableClass: 'feature-table', columns: COLUMNS, filterColumns: JIRA_FILTERS, rows: withRounds(body.features, rounds), view: tableView(tables, 'features'), rowHtml: featureRow, empty: 'No new-feature work in this span.' }), body.all)}
    ${hasRounds ? roundsFallback(rounds) : ''}
  </section>`;
};
