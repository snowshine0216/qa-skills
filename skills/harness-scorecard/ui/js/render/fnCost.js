// Cost · time · model block of one function tab (SPEC-by-function §3-5): totals strip, per-skill
// table and turnaround. Reported values only; every empty cell says why.
import { esc, plural, usd } from '../format.js';
import { TURNAROUND_LABELS } from './fnConfig.js';
import { resultCell } from './result.js';

const stat = (label, value, detail = '') =>
  `<div class="stat"><span class="stat-label">${esc(label)}</span><span class="stat-value">${value}</span>${detail ? `<span class="stat-detail">${esc(detail)}</span>` : ''}</div>`;

const modelChips = (models) => (models.length
  ? `<span class="fn-models">${models.map((m) => `<span class="chip chip-model">${esc(m)}</span>`).join('')}</span>`
  : '<span class="note">no model recorded</span>');

export const functionModels = (fn) => [...new Set(fn.skills.flatMap((s) => s.models.map((m) => m.model)).filter((m) => m && m !== '—'))].sort();

const sharedNote = (fn) => {
  const shared = fn.totals.cost.sharedAcross ?? { sessions: 0 };
  if (!shared.sessions) return '';
  return `<p class="note">Not counted here: ${plural(shared.sessions, 'session')} shared with another function (${usd(shared.costUsd ?? 0)}).</p>`;
};

const totalsStrip = (fn) => `<div class="stat-row">
    ${stat('Spend (reported)', resultCell(fn.totals.cost))}
    ${stat('AI active time', resultCell(fn.totals.time), 'model + tool time, not waiting')}
    ${stat('Turnaround', fn.turnaround[0] ? resultCell(fn.turnaround[0]) : '—', TURNAROUND_LABELS[fn.turnaround[0]?.metricId] ?? '')}
    ${stat('Models', modelChips(functionModels(fn)))}
  </div>${sharedNote(fn)}`;

const CELLS = ['cost.coverage', 'cost.per-success', 'cost.per-run', 'tokens.per-success', 'time.active-per-success', 'time.active-per-run'];
const HEADS = ['Coverage', 'USD / success', 'USD / run', 'Tokens / success', 'Active time / success', 'Active time / run'];

const skillRow = (s) => `<tr>
    <th scope="row"><b>${esc(s.label)}</b><br><span class="note">success = ${esc(s.success)}</span></th>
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

export const costBlock = (fn) => `
  <section class="section" aria-labelledby="h-${fn.id}-cost">
    <div class="section-head"><h2 id="h-${fn.id}-cost">Cost · time · model</h2>
      <p>Reported by the agent runtimes only: never priced from tokens, never estimated. Active time is model plus tool time, not time spent waiting on a person.</p></div>
    ${totalsStrip(fn)}
    ${skillTable(fn)}
    <h3 class="sub-head">Turnaround</h3>
    ${turnaroundList(fn)}
  </section>`;
