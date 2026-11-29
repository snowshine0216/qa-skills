// Cost · time · model block of one function tab (SPEC-by-function §3-5): totals strip, per-skill
// table, the records behind the Spend and turnaround. Costs come from the task-metric records (SPEC-records-only);
// every empty cell says why.
import { duration, esc, plural, usd } from '../format.js';
import { copyButton } from './evidenceItems.js';
import { attemptsEffort, effortCell, effortCoverage, effortValue } from './fnEffort.js';
import { TURNAROUND_LABELS } from './fnConfig.js';
import { isTicketed, modelChipText, modelTexts, ticketsBlock, ticketsDetail } from './fnCostTickets.js';
import { spendStat } from './fnSpend.js';
import { resultCell } from './result.js';
import { featureGroups } from './recordGroups.js';

const stat = (label, value, detail = '') =>
  `<div class="stat"><span class="stat-label">${esc(label)}</span><span class="stat-value">${value}</span>${detail ? `<span class="stat-detail">${esc(detail)}</span>` : ''}</div>`;

export { modelChipText };

const modelChips = (models) => (models.length
  ? `<span class="fn-models">${models.map((m) => `<span class="chip chip-model">${esc(m)}</span>`).join('')}</span>`
  : '<span class="note">no model recorded</span>');

// The skills' models; a ticketed tab (Defect verify) adds the models its records' steps ran on (costSteps.models, C2).
export const functionModels = (fn) => [...new Set([...fn.skills.flatMap((s) => s.models.map((m) => m.model)), ...(isTicketed(fn) ? (fn.costSteps?.models ?? []).map((m) => m.model) : [])].filter((m) => m && m !== '—'))].sort();

// The records' elapsed time (end − start of the attempts), waiting included: never AI time (T43B).
const wallCell = (time) => (Number.isFinite(time?.wallMs) ? esc(duration(time.wallMs)) : '<span class="note">—</span>');

// Defect verify (SPEC defect-verify-auto-mode C1-C3): a compact strip, a Spend naming its tickets, efforts on the chips.
export const totalsStrip = (fn) => `<div class="stat-row${isTicketed(fn) ? ' stat-row-mini' : ''}">
    ${spendStat(fn, isTicketed(fn) ? ticketsDetail(fn) : '')}
    ${stat('AI active time', resultCell(fn.totals.time), 'model + tool time, not waiting')}
    ${stat('Wall time', wallCell(fn.totals.time), 'elapsed time of the records, waiting included')}
    ${stat('Turnaround', fn.turnaround[0] ? resultCell(fn.turnaround[0]) : '—', TURNAROUND_LABELS[fn.turnaround[0]?.metricId] ?? '')}
    ${stat('Models', modelChips(modelTexts(fn, functionModels(fn))))}
    ${stat('Thinking effort', effortValue(fn.effort), effortCoverage(fn.effort))}
  </div>`;

const CELLS = ['cost.coverage', 'cost.per-success', 'cost.per-run', 'tokens.per-success', 'time.active-per-success', 'time.active-per-run'];
const HEADS = ['Coverage', 'USD / success', 'USD / run', 'Tokens / success', 'AI time / success', 'AI time / run'];

const skillRow = (fn) => (s) => `<tr>
    <th scope="row"><b>${esc(s.label)}</b><br><span class="note">${s.success ? `success = ${esc(s.success)}` : 'no success metric yet: cost per run only'}</span></th>
    <td>${modelChips(modelTexts(fn, s.models.map((m) => m.model).filter((m) => m !== '—')))}</td>
    <td>${effortCell(s.effort)}</td>
    ${CELLS.map((id) => `<td>${resultCell(s.results[id])}</td>`).join('')}
  </tr>`;

export const skillTable = (fn) => `<div class="table-scroll"><table class="cost-table">
    <caption class="note">Per skill. Spend is counted once per task-metric record.</caption>
    <thead><tr><th scope="col">Skill</th><th scope="col">Models</th><th scope="col">Effort</th>${HEADS.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${fn.skills.map(skillRow(fn)).join('')}</tbody>
  </table></div>`;

export const turnaroundList = (fn) => `<ul class="turnaround${isTicketed(fn) ? ' turnaround-mini' : ''}" aria-label="Turnaround">${fn.turnaround.map((t) =>
  `<li><span>${esc(TURNAROUND_LABELS[t.metricId] ?? t.metricId)}</span><span>${resultCell(t)}</span></li>`).join('')}</ul>`;

// ── Records behind the Spend (SPEC-unit-details §2.4, SPEC-records-only T39) ──
// One row per task-metric record the Spend counts: the record path is text to copy (records are not served).
const orNote = (value, note) => (value ?? `<span class="note">${esc(note ?? 'not reported')}</span>`);
const spendCell = (r) => `${orNote(r.costUsd === null ? null : esc(usd(r.costUsd)), r.costNote)}${r.costSource ? `<br><span class="note">${esc(r.costSource)}</span>` : ''}`;
const attemptsNote = (r) => (r.attempts.length
  ? `${esc(plural(r.attempts.length, 'attempt'))}: ${esc(r.attempts.map((a) => [a.kind, a.outcome].filter(Boolean).join(' ')).join(', '))}` : 'no attempt');
const recordRow = (r) => `<tr>
    <td class="mono">${esc(r.date ?? '—')}</td>
    <td>${esc(r.skill)}<br><span class="note mono">${esc(r.key ?? r.runId ?? '')}</span></td>
    <td class="mono">${esc(r.model ?? '—')}<br><span class="note">effort ${esc(attemptsEffort(r.attempts))}</span></td>
    <td>${spendCell(r)}</td>
    <td>${orNote(Number.isFinite(r.elapsedSeconds) ? esc(duration(r.elapsedSeconds * 1000)) : null, 'not recorded')}</td>
    <td><span class="note">${attemptsNote(r)}</span><br><span class="mono note evidence-path">${esc(r.path ?? '—')}</span>${r.path ? ` ${copyButton(r.path, 'Copy path')}` : ''}</td>
  </tr>`;
const recordTable = (records) => `<div class="table-scroll"><table class="cost-table cost-sessions-table">
    <caption class="note">Counted in the Spend and time above: one row per task-metric record, with the cost it pays this function, where that cost came from, and its wall time.</caption>
    <thead><tr><th scope="col">Day</th><th scope="col">Skill · key</th><th scope="col">Model</th><th scope="col">Spend</th><th scope="col">Wall time</th><th scope="col">Attempts · record</th></tr></thead>
    <tbody>${records.map(recordRow).join('')}</tbody></table></div>`;

// One nested details per feature: key, record count and known spend (k of n when some record has no cost).
const groupSpend = (g) => (g.usd === null ? 'spend not reported' : `${usd(g.usd)}${g.k < g.n ? ` (${g.k} of ${g.n} reported)` : ''}`);
const groupBlock = (g) => `<details class="record-group"><summary><span class="mono">${esc(g.key ?? '(no feature key)')}</span> · ${esc(plural(g.n, 'record'))} · ${esc(groupSpend(g))}</summary>${recordTable(g.records)}</details>`;
const groupedTables = (records) => featureGroups(records).map(groupBlock).join('');

// records: /api/functions → records (null on a release-scoped function); byFeature: one group per feature key.
export const recordsBlock = (records, { byFeature = false } = {}) => {
  if (!records) return '';
  const table = byFeature ? groupedTables : recordTable;
  const body = records.length ? table(records) : '<p class="note">No record in this span.</p>';
  return `<details class="cost-sessions"><summary>Records behind this (${records.length})</summary>${body}</details>`;
};

// options.recordGroups: 'feature' groups the records by feature (fnConfig.js RECORD_GROUPS).
export const costBlock = (fn, { recordGroups = null } = {}) => `
  <section class="section" aria-labelledby="h-${fn.id}-cost">
    <div class="section-head"><h2 id="h-${fn.id}-cost">Cost · time · model</h2>
      <p>From the task-metric records each skill writes (the cost and time of each attempt); never estimated. A record with no cost lowers coverage, never adds 0.</p></div>
    ${totalsStrip(fn)}
    ${isTicketed(fn) ? ticketsBlock(fn) : recordsBlock(fn.records, { byFeature: recordGroups === 'feature' })}
    ${skillTable(fn)}
    <h3 class="sub-head">Turnaround</h3>
    ${turnaroundList(fn)}
  </section>`;
