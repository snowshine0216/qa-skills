// Cost by step on a function tab (SPEC-verify-areview-cost §4.1, §4.8). Pure HTML from
// /api/functions → costSteps: a per-step table (columns follow the per-skill cost table) with the
// "(between steps)", "(shared)" and "steps not recorded" rows, then the runs, each with a Cost button
// whose panel (runCostPanel.js) waits in a <template> beside it for runCostController.js.
import { esc, plural, usd } from '../format.js';
import { msText, STEPS_FROM, tokensText, usdText } from './costCells.js';
import { dataTable, tableView } from './dataTable.js';
import { runCostPanel } from './runCostPanel.js';

const ROW_TITLES = Object.freeze({
  between: 'Usage of a run outside every one of its trace steps',
  shared: 'Usage inside the overlap of two runs of one session: counted once per session, never once per run',
  'not-recorded': 'Runs with no step records: each session\'s cost is shown once, shared by its runs',
});

const sessionNote = (s) => `<span class="note">Session <span class="mono">${esc(s.sessionId)}</span>: ${s.usd === null ? 'cost unknown' : esc(usd(s.usd))}, shared by ${esc(plural(s.runs, 'run'))}</span>`;
const notRecordedSub = (step) => (step.kind === 'not-recorded'
  ? `<tr class="subrow"><td colspan="6">${step.sessions.map(sessionNote).join(' · ')}</td></tr>` : '');

const stepRow = (rateAsOf) => (s) => `<tr>
    <th scope="row"${ROW_TITLES[s.kind] ? ` title="${esc(ROW_TITLES[s.kind])}"` : ''}>${esc(s.name)}</th>
    <td>${esc(s.runs)}</td><td>${tokensText(s.tokens)}</td><td>${usdText(s.usd, s.usdSources, rateAsOf)}</td>
    <td>${msText(s.wallMs)}</td><td>${msText(s.gateWaitMs)}</td></tr>${notRecordedSub(s)}`;

const stepsTable = (cs) => `<div class="table-scroll"><table class="cost-table cost-steps-table">
    <caption class="note">Every run in this span, per step. Tokens include cache reads and writes. AI time is the step's wall time outside a person's turn; gate wait is the time a person took at an approval.</caption>
    <thead><tr><th scope="col">Step</th><th scope="col">Runs</th><th scope="col">Tokens</th><th scope="col">USD</th><th scope="col">AI time</th><th scope="col">Gate wait</th></tr></thead>
    <tbody>${cs.steps.map(stepRow(cs.rateAsOf)).join('')}</tbody></table></div>`;

const RUN_COLUMNS = [
  { key: 'key', label: 'Run' }, { key: 'startedAt', label: 'Started' }, { key: 'source', label: 'Steps from' },
  { key: 'tokens', label: 'Tokens', sort: (r) => r.totals?.tokens ?? -1 }, { key: 'usd', label: 'USD', sort: (r) => r.totals?.usd ?? -1 },
  { key: 'wallMs', label: 'AI time', sort: (r) => r.totals?.wallMs ?? -1 }, { key: 'gateWaitMs', label: 'Gate wait', sort: (r) => r.totals?.gateWaitMs ?? -1 },
  { key: 'sessionId', label: 'Session' },
];

const runTotals = (r, rateAsOf) => (r.totals
  ? `<td>${tokensText(r.totals.tokens)}</td><td>${usdText(r.totals.usd, [r.totals.usdSource].filter(Boolean), rateAsOf)}</td><td>${msText(r.totals.wallMs)}</td><td>${msText(r.totals.gateWaitMs)}</td>`
  : '<td colspan="4"><span class="note">steps not recorded: see the session</span></td>');

const runRow = (sessions, rateAsOf) => (r) => `<tr>
    <th scope="row">${esc(r.key ?? '—')} <span class="mono note">${esc(r.runDir)}</span>
      <button type="button" class="ghost-button small" data-run-cost="${esc(r.runDir)}">Cost</button>
      <template data-run-cost-for="${esc(r.runDir)}">${runCostPanel(r, sessions.get(`${r.runtime}:${r.sessionId}`) ?? null, rateAsOf)}</template></th>
    <td class="mono">${esc(r.startedAt ?? '—')}</td><td>${esc(r.source)}</td>${runTotals(r, rateAsOf)}<td class="mono note">${esc(r.sessionId ?? '')}</td></tr>`;

const runsTable = (fn, cs, tables) => {
  const sessions = new Map(cs.sessions.map((s) => [`${s.runtime}:${s.sessionId}`, s]));
  return `<h3 class="sub-head" id="h-${fn.id}-cost-runs">Runs <span class="muted">(${cs.runs.length})</span></h3>
    ${dataTable({
    id: 'cost-runs', labelledBy: `h-${fn.id}-cost-runs`, tableClass: 'cost-runs-table', columns: RUN_COLUMNS, filterColumns: [['source', 'Steps from']],
    rows: cs.runs.map((r) => ({ ...r, source: STEPS_FROM[r.stepsFrom] ?? r.stepsFrom })), view: tableView(tables, 'cost-runs'),
    rowHtml: runRow(sessions, cs.rateAsOf), empty: 'No run in this span.',
  })}`;
};

// fn: a /api/functions function with costSteps; tables: the page's table state.
export const costStepsSection = (fn, tables) => {
  const cs = fn.costSteps;
  return `<section class="section" aria-labelledby="h-${fn.id}-cost-steps">
    <div class="section-head"><h2 id="h-${fn.id}-cost-steps">Cost by step</h2>
      <p>Each session split into its runs' steps. The Spend above stays the reported session total; a step's USD is "priced" when it comes from tokens and the repo rate table. Open a run's Cost to see its session add up.</p></div>
    ${cs.runs.length ? `${stepsTable(cs)}${runsTable(fn, cs, tables)}` : '<p class="empty">No run in this span.</p>'}
  </section>`;
};
