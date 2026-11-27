// The cost panel of one run (SPEC-verify-areview-cost §4.1, §3 rule 3). Pure: a costSteps run and
// its session from /api/functions → the #evidence-dialog content. The run's steps (its "(shared)"
// step is listed but never in its total), then its session reconciled for this function: session
// total = Σ its runs + its "(shared)" once + rest of session + its not recorded + the other
// functions' part (shown when not 0). Cost by step reads task-metric records (SPEC-records-only), so a
// run has no session (null): the panel names the run's record instead. Every string is escaped.
import { esc, plural, usd } from '../format.js';
import { msText, STEPS_FROM, tokensText, usdText } from './costCells.js';

const REASONS = Object.freeze({
  STEPS_NOT_RECORDED: 'This run predates step records: its folder has no trace.jsonl or cost_report.json.',
  NO_TRANSCRIPT: 'This run has a trace, but its session transcript could not be read, so its steps have no usage.',
  NO_RUN_COST: 'The collect has not split this session into runs yet.',
});

const header = (run) => `<header class="dialog-head">
    <div><p class="eyebrow">Cost · run</p>
      <h2 id="evidence-title">${esc(run.key ?? run.runDir)} <span class="mono note">${esc(run.runDir)}</span></h2>
      <p class="note">Session <span class="mono">${esc(run.sessionId ?? '—')}</span> · steps from ${esc(STEPS_FROM[run.stepsFrom] ?? run.stepsFrom)}${run.stage ? ` · stage ${esc(run.stage)}` : ''}${run.startedAt ? ` · started ${esc(run.startedAt)}` : ''}</p></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

const stepRow = (rateAsOf) => (s) => `<tr${s.shared ? ' class="muted"' : ''}>
    <th scope="row">${esc(s.name)}${s.shared ? '<br><span class="note">listed once for the session, not in this run\'s total</span>' : ''}</th>
    <td>${tokensText(s.tokens)}</td><td>${usdText(s.usd, [s.usdSource].filter(Boolean), rateAsOf)}</td><td>${msText(s.aiMs)}</td><td>${msText(s.wallMs)}</td><td>${msText(s.gateWaitMs)}</td></tr>`;

const totalRow = (t, rateAsOf) => `<tr class="run-cost-total"><th scope="row">Run total</th>
    <td>${tokensText(t.tokens)}</td><td>${usdText(t.usd, [t.usdSource].filter(Boolean), rateAsOf)}${t.unpricedModels?.length ? ` <span class="note">no price for ${esc(t.unpricedModels.join(', '))}</span>` : ''}</td>
    <td>${msText(t.aiMs)}</td><td>${msText(t.wallMs)}</td><td>${msText(t.gateWaitMs)}</td></tr>`;

const stepsSection = (run, session, rateAsOf) => {
  if (run.stepsFrom === 'none' || !run.totals) {
    return `<section class="evidence-section" aria-label="Steps"><h3>Steps not recorded</h3>
      <p class="note">${esc(REASONS[run.reason] ?? 'This run has no step records.')} ${session
  ? `Its session cost is shown once, shared by ${esc(plural(session.runs ?? 1, 'run'))}.` : 'Its cost is the record\'s total.'}</p></section>`;
  }
  return `<section class="evidence-section" aria-label="Steps"><h3>Steps</h3>
    <div class="table-scroll"><table class="run-cost-steps">
      <thead><tr><th scope="col">Step</th><th scope="col">Tokens</th><th scope="col">USD</th><th scope="col">AI time</th><th scope="col">Wall</th><th scope="col">Gate wait</th></tr></thead>
      <tbody>${run.steps.map(stepRow(rateAsOf)).join('')}${totalRow(run.totals, rateAsOf)}</tbody></table></div></section>`;
};

const part = (label, amount) => `<li><span>${esc(label)}:</span> ${usdText(amount, [], null)}</li>`;
const unpricedNote = (s) => `<span class="note">no price for ${esc(s.unpricedModels.join(', '))}</span>`;
// Unknown (an unpriced model) is not a mismatch: it names the model instead of a verdict.
const verdict = (s) => {
  if (s.unpricedModels?.length) return unpricedNote(s);
  return s.reconciles ? '<span class="chip chip-ok">adds up</span>' : '<span class="chip chip-fail">does not add up</span>';
};
const OTHER_LABEL = 'Other functions (their runs and usage shared with them)';
const otherPart = (s) => (s.otherFunctions === 0 || s.otherFunctions === undefined ? '' : part(OTHER_LABEL, s.otherFunctions));
const unreconciledNote = (s) => (s.unreconciled
  ? '<p class="note">The run split of this session did not add up, so it is counted as a whole session in the Spend.</p>' : '');

const reportedNote = (s) => (s.usdSource === 'priced' && s.reportedUsd !== null && s.reportedUsd !== undefined
  ? `<p class="note">Session reported by the runtime: ${esc(usd(s.reportedUsd))}. The parts are priced from the same usage, so they add up to the priced total.</p>` : '');

const splitParts = (s, rateAsOf) => `<ul class="evidence-list">
    ${part(`Runs (${s.runs - s.notRecordedRuns})`, s.runsSum)}
    ${part('(shared), once', s.shared)}
    ${part('Rest of session', s.restOfSession)}
    ${part(`Not recorded${s.notRecordedRuns ? ` (${plural(s.notRecordedRuns, 'run')})` : ''}`, s.notRecorded)}
    ${otherPart(s)}
    <li class="run-cost-sum"><span>Session total${s.usdSource ? ` (${esc(s.usdSource)})` : ''}:</span> ${usdText(s.total, [s.usdSource].filter(Boolean), rateAsOf)} ${verdict(s)}</li>
  </ul>${reportedNote(s)}${unreconciledNote(s)}`;

const unsplitNote = (s) => `<p class="note">No step records and no readable usage: the whole session (${s.total === null ? 'cost unknown' : esc(usd(s.total))}) is shown once, shared by its ${esc(plural(s.runs, 'run'))}.</p>`;

const sessionSection = (run, session, rateAsOf) => (session
  ? `<section class="evidence-section run-cost-recon" aria-label="Session reconciliation">
      <h3>Session <span class="mono">${esc(session.sessionId ?? '—')}</span></h3>
      ${session.wholeSessionUnsplit ? unsplitNote(session) : splitParts(session, rateAsOf)}</section>`
  : `<p class="note">Cost from this run's task-metric record${run.record ? ` <span class="mono">${esc(run.record)}</span>` : ''}.</p>`);

// run: a costSteps run; session: its costSteps session (or null); rateAsOf: the rate table date.
export const runCostPanel = (run, session, rateAsOf) => `${header(run)}${stepsSection(run, session, rateAsOf)}${sessionSection(run, session, rateAsOf)}`;
