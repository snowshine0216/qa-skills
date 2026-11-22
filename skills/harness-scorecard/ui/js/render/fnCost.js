// Cost · time · model block of one function tab (SPEC-by-function §3-5): totals strip, per-skill
// table and turnaround. Reported values, or priced from the transcript where a runtime reported no
// whole-session total (D1, D9; fnSpend.js names how many); every empty cell says why.
import { duration, esc, usd } from '../format.js';
import { pricedChip } from './costCells.js';
import { TURNAROUND_LABELS } from './fnConfig.js';
import { spendStat } from './fnSpend.js';
import { resultCell } from './result.js';

const stat = (label, value, detail = '') =>
  `<div class="stat"><span class="stat-label">${esc(label)}</span><span class="stat-value">${value}</span>${detail ? `<span class="stat-detail">${esc(detail)}</span>` : ''}</div>`;

const modelChips = (models) => (models.length
  ? `<span class="fn-models">${models.map((m) => `<span class="chip chip-model">${esc(m)}</span>`).join('')}</span>`
  : '<span class="note">no model recorded</span>');

export const functionModels = (fn) => [...new Set(fn.skills.flatMap((s) => s.models.map((m) => m.model)).filter((m) => m && m !== '—'))].sort();

const totalsStrip = (fn) => `<div class="stat-row">
    ${spendStat(fn)}
    ${stat('AI active time', resultCell(fn.totals.time), 'model + tool time, not waiting')}
    ${stat('Turnaround', fn.turnaround[0] ? resultCell(fn.turnaround[0]) : '—', TURNAROUND_LABELS[fn.turnaround[0]?.metricId] ?? '')}
    ${stat('Models', modelChips(functionModels(fn)))}
  </div>`;

const CELLS = ['cost.coverage', 'cost.per-success', 'cost.per-run', 'tokens.per-success', 'time.active-per-success', 'time.active-per-run'];
const HEADS = ['Coverage', 'USD / success', 'USD / run', 'Tokens / success', 'Active time / success', 'Active time / run'];

const skillRow = (s) => `<tr>
    <th scope="row"><b>${esc(s.label)}</b><br><span class="note">${s.success ? `success = ${esc(s.success)}` : 'no success metric yet: cost per run only'}</span></th>
    <td>${modelChips(s.models.map((m) => m.model).filter((m) => m !== '—'))}</td>
    ${CELLS.map((id) => `<td>${resultCell(s.results[id])}</td>`).join('')}
  </tr>`;

const skillTable = (fn) => `<div class="table-scroll"><table class="cost-table">
    <caption class="note">Per skill. Spend is counted once per session; a session shared by two skills of this function counts only in the total above.</caption>
    <thead><tr><th scope="col">Skill</th><th scope="col">Models</th>${HEADS.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${fn.skills.map(skillRow).join('')}</tbody>
  </table></div>`;

const turnaroundList = (fn) => `<ul class="turnaround" aria-label="Turnaround">${fn.turnaround.map((t) =>
  `<li><span>${esc(TURNAROUND_LABELS[t.metricId] ?? t.metricId)}</span><span>${resultCell(t)}</span></li>`).join('')}</ul>`;

// ── Sessions behind the Spend (SPEC-unit-details §2.4) ──────────────────────
const minuteUtc = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso) ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : '—');
const orNote = (value, note) => (value ?? `<span class="note">${esc(note ?? 'not reported')}</span>`);
const amount = (v) => (v === null || v === undefined ? 'unknown' : usd(v));
// A session split by its runs: the part the Spend counts of the session total, and what it leaves out.
const countedCell = (s) => `${esc(amount(s.counted.costUsd))} of ${esc(amount(s.costUsd))}${(s.counted.outsideUsd ?? 0) > 0
  ? `<br><span class="note">${esc(usd(s.counted.outsideUsd))} outside its runs, not counted</span>` : ''}`;
// A priced session says so, and names the partial report it replaced (D9).
const partialNote = (s) => (Number.isFinite(s.reportedPartialUsd)
  ? `<br><span class="note">reported ${esc(usd(s.reportedPartialUsd))} covered only the last process</span>` : '');
const pricedMark = (s) => (s.costSource === 'priced' && s.costUsd !== null ? ` ${pricedChip(s.rateAsOf)}${partialNote(s)}` : '');
// Its run split did not reconcile to the session total, so the whole session is counted instead.
const unreconciledNote = (s) => (s.unreconciled ? '<br><span class="note">run split did not add up: counted as a whole session</span>' : '');
const sessionRow = (s) => `<tr>
    <td class="mono">${esc(minuteUtc(s.startedAt))}</td>
    <td>${esc(s.skills.join(', '))}<br><span class="note mono">${esc(s.keys.join(', ') || s.runs.join(', '))}</span></td>
    <td class="mono">${esc(s.model ?? '—')}</td>
    <td>${s.counted ? countedCell(s) : orNote(s.costUsd === null ? null : esc(usd(s.costUsd)), s.costNote)}${pricedMark(s)}${unreconciledNote(s)}</td>
    <td>${orNote(s.activeMs === null ? null : esc(duration(s.activeMs)), s.timeNote)}</td>
    <td class="mono note">${esc(s.runtime ?? '')} ${esc(s.sessionId ?? '')}</td>
  </tr>`;
const sessionTable = (list, caption) => `<div class="table-scroll"><table class="cost-table cost-sessions-table">
    <caption class="note">${esc(caption)}</caption>
    <thead><tr><th scope="col">Started</th><th scope="col">Skill · tickets</th><th scope="col">Model</th><th scope="col">Spend</th><th scope="col">Active time</th><th scope="col">Session</th></tr></thead>
    <tbody>${list.map(sessionRow).join('')}</tbody></table></div>`;

// sessions: /api/functions → sessions { members, shared }.
export const sessionsBlock = (sessions) => {
  if (!sessions) return '';
  const { members, shared } = sessions;
  const body = [
    members.length ? sessionTable(members, 'Counted in the Spend and active time above. Reported by the runtime, or priced from the transcript where it reported no whole-session total.') : '',
    shared.length ? sessionTable(shared, `Shared with another function, not counted (${shared.length})`) : '',
  ].join('') || '<p class="note">No session in this span.</p>';
  return `<details class="cost-sessions"><summary>Sessions behind this (${members.length})</summary>${body}</details>`;
};

export const costBlock = (fn) => `
  <section class="section" aria-labelledby="h-${fn.id}-cost">
    <div class="section-head"><h2 id="h-${fn.id}-cost">Cost · time · model</h2>
      <p>Reported by the agent runtimes, or priced from the session transcript at the repo rate table where a runtime reported no whole-session total; never estimated. Active time is model plus tool time, not time spent waiting on a person.</p></div>
    ${totalsStrip(fn)}
    ${sessionsBlock(fn.sessions)}
    ${skillTable(fn)}
    <h3 class="sub-head">Turnaround</h3>
    ${turnaroundList(fn)}
  </section>`;
