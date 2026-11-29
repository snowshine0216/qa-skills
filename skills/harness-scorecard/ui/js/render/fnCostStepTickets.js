// Cost by step on Defect verify (SPEC defect-verify-auto-mode C6, C7). Pure HTML from /api/functions → costSteps
// with byTicket: each step is its own <tbody>; ticking its checkbox shows one row per ticket (Jira key, runs, tokens,
// USD, AI time, wall). Step and ticket rows name the model and thinking effort they ran on ("not recorded" when the
// records say neither). No script: costSteps.css shows a ticked step's ticket rows.
import { esc, plural } from '../format.js';
import { msText, tokensText, usdText } from './costCells.js';
import { jiraLink } from './jira.js';

/** costSteps → true when its step rows carry tickets (the Defect verify view). */
export const hasTickets = (cs) => cs.steps.some((s) => Array.isArray(s.tickets));

const NOT_RECORDED = '<span class="note">not recorded</span>';

/** { models, efforts } → plain "model · effort" text, models and efforts each joined; null with neither. */
export const modelEffortText = ({ models = [], efforts = [] }) => {
  if (!models.length && !efforts.length) return null;
  const model = models.length ? models.join(', ') : 'model not recorded';
  return efforts.length ? `${model} · ${efforts.join(', ')}` : model;
};

/** a step or ticket row → "model · effort" HTML; "not recorded" with neither. */
export const modelEffortCell = (row) => {
  const text = modelEffortText(row);
  return text === null ? NOT_RECORDED : esc(text);
};

const COVERAGE_TITLE = 'The sum of the known costs: a record with no cost adds nothing, never $0';
const coverageNote = (c) => (c && c.k > 0 && c.k < c.n
  ? ` <span class="note" title="${esc(COVERAGE_TITLE)}">(${esc(c.k)} of ${esc(plural(c.n, 'record'))} reported)</span>` : '');

const figures = (r, rateAsOf) => `<td>${esc(r.runs)}</td><td>${tokensText(r.tokens)}</td><td>${usdText(r.usd, r.usdSources, rateAsOf)}${coverageNote(r.usdCoverage)}</td>
    <td>${msText(r.aiMs)}</td><td>${msText(r.wallMs)}</td>`;

const ticketRow = (rateAsOf) => (t) => `<tr class="cs-ticket-row"><th scope="row">${t.key ? jiraLink(t.key) : '<span class="note">no key</span>'}</th>
    ${figures(t, rateAsOf)}<td>${msText(t.gateWaitMs)}</td><td>${modelEffortCell(t)}</td></tr>`;

const pick = (s, i) => `<label class="cs-key"><input type="checkbox" class="cs-pick" id="cs-pick-${i}" aria-label="${esc(`Show the tickets of ${s.name}`)}"> ${esc(s.name)}</label>`;

const stepBody = (rateAsOf) => (s, i) => `<tbody class="cs-step" data-step="${esc(s.name)}">
    <tr class="cs-step-row"><th scope="row">${s.tickets?.length ? pick(s, i) : esc(s.name)}</th>
    ${figures(s, rateAsOf)}<td>${msText(s.gateWaitMs)}</td><td>${modelEffortCell(s)}</td></tr>
    ${(s.tickets ?? []).map(ticketRow(rateAsOf)).join('')}</tbody>`;

const HEADS = ['Step', 'Runs', 'Tokens', 'USD', 'AI time', 'Wall', 'Gate wait', 'Model · effort'];

/** costSteps → the per-step table with ticket rows (no Runs table follows it). */
export const ticketStepsTable = (cs) => `<div class="table-scroll"><table class="cost-table cost-steps-table cs-tickets-table">
    <caption class="note">Every run in this span, per step. Tick a step to see it per ticket. Tokens include cache reads and writes. AI time is the model and tool time the record reports, waiting on a person left out; wall is the step's window; gate wait is the time a person took at an approval. Model and thinking effort are the step's, else its record's.</caption>
    <thead><tr>${HEADS.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    ${cs.steps.map(stepBody(cs.rateAsOf)).join('')}</table></div>`;
