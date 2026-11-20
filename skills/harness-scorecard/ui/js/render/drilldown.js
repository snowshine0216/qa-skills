// TC drill-down from /api/tcs and the data-coverage view from /api/coverage. Pure HTML builders.
import { esc } from '../format.js';
import { chip } from './primitives.js';
import { jiraLink } from './jira.js';

const PAGE = 50;

const outcome = (t) => {
  if (t.known) return ['pending', 'Known issue'];
  if (t.hand === 'product') return ['fail', `Product${t.jiraKeys.length ? ` · ${t.jiraKeys.join(', ')}` : ''}`];
  if (t.hand === 'hand-pass') return ['ok', t.fix ? `Script · fix reached “${t.fix.step}”` : 'Script (hand pass)'];
  if (t.hand === 'fallback') return ['block', `Fallback: ${t.fallbackReason ?? 'other'}`];
  if (t.fix) return ['pending', `Fix reached “${t.fix.step}”`];
  return ['pending', 'No hand check or fix recorded'];
};

const TONE_TEXT = { ok: 'script', fail: 'product', block: 'blocked', pending: 'open' };

// "20261106-reporteditor/reporteditor-review-2026-11-06-summary.json" → folder + file name only.
const shortSource = (ref) => {
  const parts = String(ref ?? '').split(/[/!]/).filter((p) => p && p !== '.');
  return parts.length > 2 ? `${parts[0]}/…/${parts.at(-1)}` : parts.join('/');
};

export const filterTcs = (tcs, query) => {
  const q = query.trim().toLowerCase();
  return q ? tcs.filter((t) => `${t.tc} ${t.job ?? ''} ${t.view ?? ''} ${t.triage} ${t.jiraKeys.join(' ')}`.toLowerCase().includes(q)) : tcs;
};

const row = (t) => {
  const [tone, text] = outcome(t);
  return `<tr>
    <td class="mono">${esc(t.date)}</td>
    <th scope="row" class="mono">${esc(t.tc)}</th>
    <td>${esc(t.view ?? '—')}</td>
    <td>${esc(t.job ?? '—')}</td>
    <td>${esc(t.triage)}</td>
    <td class="outcome">${chip(TONE_TEXT[tone], tone)} ${esc(text)}${t.corrected ? ' <span class="stage-tag">corrected</span>' : ''}</td>
    <td class="mono note source" title="${esc(t.source)}">${esc(shortSource(t.source))}</td>
  </tr>`;
};

export const renderDrilldown = (tcs) =>
  tcs.length
    ? `<div class="table-scroll"><table>
        <caption>Showing ${Math.min(PAGE, tcs.length)} of ${tcs.length} TCs · newest first · Source = the file the row came from (check it in ~/Work/qa-runs).</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">TC</th><th scope="col">View</th><th scope="col">Job</th><th scope="col">Triage</th><th scope="col">Outcome</th><th scope="col">Source</th></tr></thead>
        <tbody>${tcs.slice(0, PAGE).map(row).join('')}</tbody></table></div>`
    : '<p class="empty" role="status">No TCs match these filters.</p>';

const STATUS_TONE = { ok: 'ok', partial: 'block', failed: 'fail' };

// Defects carrying an AI claim label and ai-missed (SPEC-stage-3 §1); nothing when there are none.
const labelConflictsNote = (keys = []) => (keys.length
  ? `<p class="note label-conflicts">Label conflicts (AI claim and ai-missed): ${keys.map(jiraLink).join(', ')}</p>`
  : '');

// Pending units no card, date or event settles (SPEC-no-silent-pending §3); nothing when there are none.
const WHY = {
  'card-missing': (u) => `card due ${u.due ?? 'now'} is missing from Needs your input`,
  stale: (u) => `still waiting since ${u.due}: close the plan or finish the run`,
  'no-route': () => 'nothing is set to settle it',
};
const stuckLine = (u) => `<li><span class="mono">${esc(u.rowId ?? '—')}</span> · ${esc(u.metricId)} · ${esc((WHY[u.why] ?? (() => u.why))(u))}${u.text ? ` · ${esc(u.text)}` : ''}</li>`;
const stuckNote = (units = []) => (units.length
  ? `<div class="note stuck-units" role="alert"><p>${units.length} pending unit${units.length === 1 ? ' is' : 's are'} stuck: no card, date or event settles ${units.length === 1 ? 'it' : 'them'}.</p><ul>${units.map(stuckLine).join('')}</ul></div>`
  : '');

export const renderCoverage = ({ sources, labelConflicts, stuckUnits }) => {
  if (!sources.length) return '<p class="empty" role="status">Nothing collected yet. Run Refresh (or <code>run.sh collect</code>).</p>';
  const body = sources.map((s) => `<tr>
    <th scope="row">${esc(s.sourceId)}</th>
    <td>${chip(s.status, STATUS_TONE[s.status] ?? 'pending')}</td>
    <td class="num">${s.itemsRead}</td>
    <td>${s.quarantined.length ? `<details><summary>${s.quarantined.length} quarantined</summary><ul>${s.quarantined.map((q) => `<li class="mono">${esc(q.ref)} — ${esc(q.reason)}${q.detail ? ` (${esc(q.detail)})` : ''}</li>`).join('')}</ul></details>` : '<span class="note">none</span>'}</td>
    <td>${(s.warnings ?? []).length ? `<details><summary>${s.warnings.length} warnings</summary><ul>${s.warnings.map((w) => `<li class="mono">${esc(w.ref)} — ${esc(w.reason)}${w.expected !== undefined ? ` (expected ${w.expected}, got ${w.actual})` : ''}</li>`).join('')}</ul></details>` : '<span class="note">none</span>'}</td>
  </tr>`).join('');
  return `<div class="table-scroll"><table>
    <thead><tr><th scope="col">Source</th><th scope="col">Status</th><th scope="col" class="num">Files read</th><th scope="col">Quarantine</th><th scope="col">Warnings</th></tr></thead>
    <tbody>${body}</tbody></table></div>${labelConflictsNote(labelConflicts)}${stuckNote(stuckUnits)}`;
};
