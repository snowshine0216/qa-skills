// The cost panel of one run (SPEC-verify-areview-cost §4.1; SPEC-records-only T38). Pure: a costSteps run from
// /api/functions → the #evidence-dialog content: the run's steps and total, then the task-metric record its
// cost comes from, with its attempts (model and thinking effort; unknown reads "not recorded"). Every string is escaped.
import { esc } from '../format.js';
import { msText, STEPS_FROM, tokensText, usdText } from './costCells.js';
import { attemptEffort } from './fnEffort.js';

const REASONS = Object.freeze({
  STEPS_NOT_RECORDED: 'This run predates step records: its folder has no trace.jsonl or cost_report.json.',
});

const header = (run) => `<header class="dialog-head">
    <div><p class="eyebrow">Cost · run</p>
      <h2 id="evidence-title">${esc(run.key ?? run.runDir)} <span class="mono note">${esc(run.runDir)}</span></h2>
      <p class="note">Session <span class="mono">${esc(run.sessionId ?? '—')}</span> · steps from ${esc(STEPS_FROM[run.stepsFrom] ?? run.stepsFrom)}${run.stage ? ` · stage ${esc(run.stage)}` : ''}${run.startedAt ? ` · started ${esc(run.startedAt)}` : ''}</p></div>
    <button type="button" class="ghost-button" data-close>Close</button>
  </header>`;

const stepRow = (rateAsOf) => (s) => `<tr>
    <th scope="row">${esc(s.name)}</th>
    <td>${tokensText(s.tokens)}</td><td>${usdText(s.usd, [s.usdSource].filter(Boolean), rateAsOf)}</td><td>${msText(s.aiMs)}</td><td>${msText(s.wallMs)}</td><td>${msText(s.gateWaitMs)}</td></tr>`;

const totalRow = (t, rateAsOf) => `<tr class="run-cost-total"><th scope="row">Run total</th>
    <td>${tokensText(t.tokens)}</td><td>${usdText(t.usd, [t.usdSource].filter(Boolean), rateAsOf)}${t.unpricedModels?.length ? ` <span class="note">no price for ${esc(t.unpricedModels.join(', '))}</span>` : ''}</td>
    <td>${msText(t.aiMs)}</td><td>${msText(t.wallMs)}</td><td>${msText(t.gateWaitMs)}</td></tr>`;

const stepsSection = (run, rateAsOf) => {
  if (run.stepsFrom === 'none') {
    return `<section class="evidence-section" aria-label="Steps"><h3>Steps not recorded</h3>
      <p class="note">${esc(REASONS[run.reason] ?? 'This run has no step records.')} Its cost is the record's total.</p></section>`;
  }
  return `<section class="evidence-section" aria-label="Steps"><h3>Steps</h3>
    <div class="table-scroll"><table class="run-cost-steps">
      <thead><tr><th scope="col">Step</th><th scope="col">Tokens</th><th scope="col">USD</th><th scope="col">AI time</th><th scope="col">Wall</th><th scope="col">Gate wait</th></tr></thead>
      <tbody>${run.steps.map(stepRow(rateAsOf)).join('')}${totalRow(run.totals, rateAsOf)}</tbody></table></div></section>`;
};

const attemptItem = (a) => `<li>${esc([a.n, a.kind, a.outcome].filter((v) => v !== null && v !== undefined).join(' '))}
    · <span class="mono">${esc(a.model ?? '—')}</span> · <span class="note">effort ${esc(attemptEffort(a))}</span></li>`;

// The record's attempts (recordRuns.mjs attempts); a run without any shows none.
const attemptsSection = (run) => (Array.isArray(run.attempts) && run.attempts.length
  ? `<section class="evidence-section" aria-label="Attempts"><h3>Attempts</h3><ul class="run-cost-attempts">${run.attempts.map(attemptItem).join('')}</ul></section>`
  : '');

const recordNote = (run) => `<p class="note">Cost from this run's task-metric record${run.record ? ` <span class="mono">${esc(run.record)}</span>` : ''}.</p>`;

// run: a costSteps run; rateAsOf: the rate table date.
export const runCostPanel = (run, rateAsOf) => `${header(run)}${stepsSection(run, rateAsOf)}${attemptsSection(run)}${recordNote(run)}`;
