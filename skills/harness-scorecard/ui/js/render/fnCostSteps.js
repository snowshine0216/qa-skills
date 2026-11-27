// Cost by step on a function tab (SPEC-verify-areview-cost §4.1, §4.4, §4.8). Pure HTML from
// /api/functions → costSteps: a per-step table (columns follow the per-skill cost table) with the
// "(between steps)", "(shared)" and "steps not recorded" rows, then the runs, each with a Cost button
// whose panel (runCostPanel.js) waits in a <template> beside it for runCostController.js. A view
// with stages (Automation review) reads "Cost by stage": each stage row (its subtotal) is followed
// by its own step rows, and the runs table names each run's stage. Panels are keyed by session and
// run key, so two stages of one run folder, and one run seen in two sessions, keep their own panels.
import { esc, plural, usd } from '../format.js';
import { msText, STEPS_FROM, tokensText, usdText } from './costCells.js';
import { dataTable, tableView } from './dataTable.js';
import { runCostPanel } from './runCostPanel.js';

const ROW_TITLES = Object.freeze({
  between: 'Usage of a run outside every one of its trace steps',
  shared: 'Usage inside the overlap of two runs with steps in one session: counted once per session, never once per run',
  'not-recorded': 'Runs with no step records: each session\'s cost is shown once, shared by its runs (usage shared only by such runs included)',
});

const sessionNote = (s) => `<span class="note">Session <span class="mono">${esc(s.sessionId)}</span>: ${s.usd === null ? 'cost unknown' : esc(usd(s.usd))}, shared by ${esc(plural(s.runs, 'run'))}</span>`;
const notRecordedSub = (step) => (step.kind === 'not-recorded'
  ? `<tr class="subrow"><td colspan="7">${step.sessions.map(sessionNote).join(' · ')}</td></tr>` : '');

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
    <td>${msText(s.aiMs)}</td><td>${msText(s.wallMs)}</td><td>${msText(s.gateWaitMs)}</td></tr>${notRecordedSub(s)}`;

const isStaged = (cs) => cs.steps.some((s) => s.kind === 'stage');
const STAGE_CAPTION = ' Each stage row is the subtotal of the steps listed under it.';

const stepsTable = (cs) => `<div class="table-scroll"><table class="cost-table cost-steps-table">
    <caption class="note">Every run in this span, per ${isStaged(cs) ? 'stage and ' : ''}step. Tokens include cache reads and writes. AI time is the model and tool time the record reports, waiting on a person left out; wall is the step's window; gate wait is the time a person took at an approval.${isStaged(cs) ? STAGE_CAPTION : ''}</caption>
    <thead><tr><th scope="col">${isStaged(cs) ? 'Stage · step' : 'Step'}</th><th scope="col">Runs</th><th scope="col">Tokens</th><th scope="col">USD</th><th scope="col">AI time</th><th scope="col">Wall</th><th scope="col">Gate wait</th></tr></thead>
    <tbody>${cs.steps.map(stepRow(cs.rateAsOf)).join('')}</tbody></table></div>`;

const STAGE_COLUMN = { key: 'stage', label: 'Stage' };
const RUN_COLUMNS = [
  { key: 'key', label: 'Run' }, { key: 'startedAt', label: 'Started' }, { key: 'source', label: 'Steps from' },
  { key: 'tokens', label: 'Tokens', sort: (r) => r.totals?.tokens ?? -1 }, { key: 'usd', label: 'USD', sort: (r) => r.totals?.usd ?? -1 },
  { key: 'aiMs', label: 'AI time', sort: (r) => r.totals?.aiMs ?? -1 }, { key: 'wallMs', label: 'Wall', sort: (r) => r.totals?.wallMs ?? -1 },
  { key: 'gateWaitMs', label: 'Gate wait', sort: (r) => r.totals?.gateWaitMs ?? -1 },
  { key: 'sessionId', label: 'Session' },
];

const runTotals = (r, rateAsOf) => (r.totals
  ? `<td>${tokensText(r.totals.tokens)}</td><td>${usdText(r.totals.usd, [r.totals.usdSource].filter(Boolean), rateAsOf)}</td><td>${msText(r.totals.aiMs)}</td><td>${msText(r.totals.wallMs)}</td><td>${msText(r.totals.gateWaitMs)}</td>`
  : '<td colspan="5"><span class="note">steps not recorded: see the session</span></td>');

const panelKey = (r) => `${r.runtime}:${r.sessionId}|${r.runKey ?? r.runDir}`;
const stageCell = (r, staged) => (staged ? `<td>${esc(r.stage ?? '—')}</td>` : '');

const runRow = (sessions, rateAsOf, staged) => (r) => `<tr>
    <th scope="row">${esc(r.key ?? '—')} <span class="mono note">${esc(r.runDir)}</span>
      <button type="button" class="ghost-button small" data-run-cost="${esc(panelKey(r))}">Cost</button>
      <template data-run-cost-for="${esc(panelKey(r))}">${runCostPanel(r, sessions.get(`${r.runtime}:${r.sessionId}`) ?? null, rateAsOf)}</template></th>
    ${stageCell(r, staged)}<td class="mono">${esc(r.startedAt ?? '—')}</td><td>${esc(r.source)}</td>${runTotals(r, rateAsOf)}<td class="mono note">${esc(r.sessionId ?? '')}</td></tr>`;

const runsTable = (fn, cs, tables) => {
  const sessions = new Map(cs.sessions.map((s) => [`${s.runtime}:${s.sessionId}`, s]));
  const staged = cs.runs.some((r) => r.stage);
  const columns = staged ? [RUN_COLUMNS[0], STAGE_COLUMN, ...RUN_COLUMNS.slice(1)] : RUN_COLUMNS;
  return `<h3 class="sub-head" id="h-${fn.id}-cost-runs">Runs <span class="muted">(${cs.runs.length})</span></h3>
    ${dataTable({
    id: 'cost-runs', labelledBy: `h-${fn.id}-cost-runs`, tableClass: 'cost-runs-table', columns, filterColumns: staged ? [['stage', 'Stage'], ['source', 'Steps from']] : [['source', 'Steps from']],
    rows: cs.runs.map((r) => ({ ...r, source: STEPS_FROM[r.stepsFrom] ?? r.stepsFrom })), view: tableView(tables, 'cost-runs'),
    rowHtml: runRow(sessions, cs.rateAsOf, staged), empty: 'No run in this span.',
  })}`;
};

// fn: a /api/functions function with costSteps; tables: the page's table state.
export const costStepsSection = (fn, tables) => {
  const cs = fn.costSteps;
  return `<section class="section" aria-labelledby="h-${fn.id}-cost-steps">
    <div class="section-head"><h2 id="h-${fn.id}-cost-steps">${isStaged(cs) ? 'Cost by stage' : 'Cost by step'}</h2>
      <p>Each run's ${isStaged(cs) ? 'stages and ' : ''}steps, from its task-metric record. The steps add up to the Spend above, the sum of this function's records. A step's USD is "priced" when it comes from tokens and the repo rate table. Open a run's Cost to see its steps and its record.</p></div>
    ${cs.runs.length ? `${stepsTable(cs)}${runsTable(fn, cs, tables)}` : '<p class="empty">No run in this span.</p>'}
  </section>`;
};
