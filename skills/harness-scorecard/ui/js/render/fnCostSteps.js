// Cost by step on a function tab (SPEC-verify-areview-cost §4.1, §4.4; SPEC-records-only T38). Pure HTML from
// /api/functions → costSteps (task-metric records): a per-step table (columns follow the per-skill cost table)
// with the "(between steps)" and "(not recorded)" rows, then the runs, each with a Cost button whose panel
// (runCostPanel.js) waits in a <template> beside it for runCostController.js. A view with stages (Automation
// review) reads "Cost by stage": each stage row (its subtotal) is followed by its own step rows, and the runs
// table names each run's stage. Panels are keyed by session and run key, so two stages of one record keep
// their own panels.
import { esc, plural, usd } from '../format.js';
import { msText, STEPS_FROM, tokensText, usdText } from './costCells.js';
import { dataTable, tableView } from './dataTable.js';
import { hasTickets, ticketStepsTable } from './fnCostStepTickets.js';
import { runCostPanel } from './runCostPanel.js';

const ROW_TITLES = Object.freeze({
  between: 'Usage of a run outside every one of its trace steps',
});

// A row with an unknown-cost record shows the known sum and its coverage, as Spend does (T43B).
const COVERAGE_TITLE = 'The sum of the known costs: a record with no cost adds nothing, never $0';
const coverageNote = (c) => (c && c.k > 0 && c.k < c.n
  ? ` <span class="note" title="${esc(COVERAGE_TITLE)}">(${esc(c.k)} of ${esc(plural(c.n, 'record'))} reported)</span>` : '');

const STAGE_TITLE = 'Stage subtotal: the sum of the step rows under it';
const rowClass = (s) => (s.kind === 'stage' ? ' class="stage-row"' : s.stage ? ' class="stage-step"' : '');
const rowTitle = (s) => (s.kind === 'stage' ? STAGE_TITLE : ROW_TITLES[s.kind]);

const stepRow = (rateAsOf) => (s) => `<tr${rowClass(s)}>
    <th scope="row"${rowTitle(s) ? ` title="${esc(rowTitle(s))}"` : ''}>${esc(s.name)}</th>
    <td>${esc(s.runs)}</td><td>${tokensText(s.tokens)}</td><td>${usdText(s.usd, s.usdSources, rateAsOf)}${coverageNote(s.usdCoverage)}</td>
    <td>${msText(s.aiMs)}</td><td>${msText(s.wallMs)}</td><td>${msText(s.gateWaitMs)}</td></tr>`;

const isStaged = (cs) => cs.steps.some((s) => s.kind === 'stage');
const STAGE_CAPTION = ' Each stage row is the subtotal of the steps listed under it.';

const stepsTable = (cs) => `<div class="table-scroll"><table class="cost-table cost-steps-table">
    <caption class="note">Every run in this span, per ${isStaged(cs) ? 'stage and ' : ''}step. Tokens include cache reads and writes. AI time is the model and tool time the record reports, waiting on a person left out; wall is the step's window; gate wait is the time a person took at an approval.${isStaged(cs) ? STAGE_CAPTION : ''}</caption>
    <thead><tr><th scope="col">${isStaged(cs) ? 'Stage · step' : 'Step'}</th><th scope="col">Runs</th><th scope="col">Tokens</th><th scope="col">USD</th><th scope="col">AI time</th><th scope="col">Wall</th><th scope="col">Gate wait</th></tr></thead>
    <tbody>${cs.steps.map(stepRow(cs.rateAsOf)).join('')}</tbody></table></div>`;

// SPEC-nft-tab-layout L3: what the "(not recorded)" row is, with its share of the table. $Y is the sum of the
// rows, which is the Spend above by construction. Flat views only: a staged view (Automation review) gives one
// record split across stages a "(not recorded)" row per stage, so its record counts would over-count.
const NOT_RECORDED = '(not recorded)';
const knownSum = (rows) => rows.reduce((a, s) => a + (Number.isFinite(s.usd) ? s.usd : 0), 0);
const recordsOf = (s) => s.usdCoverage?.n ?? s.runs;

const notRecordedNote = (cs) => {
  const rows = cs.steps.filter((s) => s.name === NOT_RECORDED);
  if (!rows.length || isStaged(cs)) return '';
  const n = rows.reduce((a, s) => a + recordsOf(s), 0);
  const share = rows.some((s) => Number.isFinite(s.usd)) ? `: ${usd(knownSum(rows))} of ${usd(knownSum(cs.steps))}` : '';
  return `<p class="note cost-steps-note">${esc(NOT_RECORDED)} is the cost of ${esc(plural(n, 'record'))} that ${n === 1 ? 'carries' : 'carry'} no step trace${share}. Today that is the backfilled history; runs that write a stage trace split into steps.</p>`;
};

const STAGE_COLUMN = { key: 'stage', label: 'Stage' };
const RUN_COLUMNS = [
  { key: 'key', label: 'Run' }, { key: 'startedAt', label: 'Started' }, { key: 'source', label: 'Steps from' },
  { key: 'tokens', label: 'Tokens', sort: (r) => r.totals?.tokens ?? -1 }, { key: 'usd', label: 'USD', sort: (r) => r.totals?.usd ?? -1 },
  { key: 'aiMs', label: 'AI time', sort: (r) => r.totals?.aiMs ?? -1 }, { key: 'wallMs', label: 'Wall', sort: (r) => r.totals?.wallMs ?? -1 },
  { key: 'gateWaitMs', label: 'Gate wait', sort: (r) => r.totals?.gateWaitMs ?? -1 },
  { key: 'sessionId', label: 'Session' },
];

// Every record run has totals (recordRuns.mjs).
const runTotals = ({ totals: t }, rateAsOf) =>
  `<td>${tokensText(t.tokens)}</td><td>${usdText(t.usd, [t.usdSource].filter(Boolean), rateAsOf)}</td><td>${msText(t.aiMs)}</td><td>${msText(t.wallMs)}</td><td>${msText(t.gateWaitMs)}</td>`;

const panelKey = (r) => `${r.runtime}:${r.sessionId}|${r.runKey ?? r.runDir}`;
const stageCell = (r, staged) => (staged ? `<td>${esc(r.stage ?? '—')}</td>` : '');

const runRow = (rateAsOf, staged) => (r) => `<tr>
    <th scope="row">${esc(r.key ?? '—')} <span class="mono note">${esc(r.runDir)}</span>
      <button type="button" class="ghost-button small" data-run-cost="${esc(panelKey(r))}">Cost</button>
      <template data-run-cost-for="${esc(panelKey(r))}">${runCostPanel(r, rateAsOf)}</template></th>
    ${stageCell(r, staged)}<td class="mono">${esc(r.startedAt ?? '—')}</td><td>${esc(r.source)}</td>${runTotals(r, rateAsOf)}<td class="mono note">${esc(r.sessionId ?? '')}</td></tr>`;

const runsTable = (fn, cs, tables) => {
  const staged = cs.runs.some((r) => r.stage);
  const columns = staged ? [RUN_COLUMNS[0], STAGE_COLUMN, ...RUN_COLUMNS.slice(1)] : RUN_COLUMNS;
  return `<h3 class="sub-head" id="h-${fn.id}-cost-runs">Runs <span class="muted">(${cs.runs.length})</span></h3>
    ${dataTable({
    id: 'cost-runs', labelledBy: `h-${fn.id}-cost-runs`, tableClass: 'cost-runs-table', columns, filterColumns: staged ? [['stage', 'Stage'], ['source', 'Steps from']] : [['source', 'Steps from']],
    rows: cs.runs.map((r) => ({ ...r, source: STEPS_FROM[r.stepsFrom] ?? r.stepsFrom })), view: tableView(tables, 'cost-runs'),
    rowHtml: runRow(cs.rateAsOf, staged), empty: 'No run in this span.',
  })}`;
};

// Defect verify (byTicket steps, SPEC defect-verify-auto-mode C6, C7): steps expand per ticket, and no Runs table.
const stepsAndRuns = (fn, cs, tables) => (hasTickets(cs) ? ticketStepsTable(cs) : `${stepsTable(cs)}${notRecordedNote(cs)}${runsTable(fn, cs, tables)}`);

// fn: a /api/functions function with costSteps; tables: the page's table state.
export const costStepsSection = (fn, tables) => {
  const cs = fn.costSteps;
  return `<section class="section" aria-labelledby="h-${fn.id}-cost-steps">
    <div class="section-head"><h2 id="h-${fn.id}-cost-steps">${isStaged(cs) ? 'Cost by stage' : 'Cost by step'}</h2>
      <p>Each run's ${isStaged(cs) ? 'stages and ' : ''}steps, from its task-metric record. The steps add up to the Spend above, the sum of this function's records. A step's USD is "priced" when it comes from tokens and the repo rate table. Open a run's Cost to see its steps and its record.</p></div>
    ${cs.runs.length ? stepsAndRuns(fn, cs, tables) : '<p class="empty">No run in this span.</p>'}
  </section>`;
};
