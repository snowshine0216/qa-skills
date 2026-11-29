// An Automation review metric drill (SPEC areview-tab-disclosure D2): pipeline → job → TC or defect, each level
// closed until opened. Pure HTML from /api/areview-drills → drills[metricId]; the levels add up to the tile.
// failIndex: Map "pipeline|tc" → a TC fail-frequency entry (/api/tc-fail-frequency), shown on each TC row.
import { esc, pct } from '../format.js';
import { chip } from './primitives.js';
import { evidenceButton } from './evidencePanel.js';
import { jiraLink } from './jira.js';
import { DRILL_OUTCOMES } from './fnConfig.js';

const DEFAULT_OUTCOMES = Object.freeze({ hit: 'Hit', miss: 'Miss', pending: 'Pending' });
const outcomesOf = (id) => DRILL_OUTCOMES[id] ?? DEFAULT_OUTCOMES;
const isDefectMetric = (id) => id.startsWith('defect.');

// count: a count metric (defect.count) shows how many, not a rate.
const levelValue = (l, count) => {
  if (count) return `<b>${l.n + l.pending}</b>`;
  return l.n ? `<b>${esc(pct(l.k / l.n))}</b> <small>${l.k}/${l.n}</small>` : '<span class="note">—</span>';
};
const pendingText = (l) => (l.pending ? `<span class="note">${l.pending} pending</span>` : '');
const levelSummary = (name, l, count, cls = '') => `<summary><span class="mdrill-name${cls}">${name}</span><span class="mdrill-value">${levelValue(l, count)}</span>${pendingText(l)}</summary>`;

const outcomeChip = (id, hit) => {
  const words = outcomesOf(id);
  if (hit === true) return chip(words.hit, 'ok');
  if (hit === false) return chip(words.miss, 'fail');
  return chip(words.pending, 'pending');
};

const failText = (failIndex, pipeline, tc) => {
  const e = failIndex?.get(`${pipeline}|${tc}`);
  return e ? `<span title="failed rounds ÷ rounds reviewed">${e.failedRounds}/${e.roundsReviewed}</span>` : '<span class="note">—</span>';
};
const evidence = (u) => (u.evidenceId ? evidenceButton(u.evidenceId, u.key) : '');
const jiraText = (keys) => (keys.length ? keys.map(jiraLink).join(' ') : '<span class="note">—</span>');
const noteText = (value) => (value ? esc(value) : '<span class="note">—</span>');

const tcRow = (id, pipeline, failIndex) => (u) => `<tr>
    <th scope="row" class="mono">${esc(u.key)}</th><td class="mono">${esc(u.date ?? '—')}</td><td>${outcomeChip(id, u.hit)}</td>
    <td>${noteText(u.triage)}</td><td>${noteText(u.hand)}</td><td>${jiraText(u.jiraKeys)}</td><td class="num">${failText(failIndex, pipeline, u.key)}</td>
    <td>${evidence(u)}${u.reason ? `<br><span class="note">${esc(u.reason)}</span>` : ''}</td></tr>`;
const defectRow = (id) => (u) => `<tr>
    <th scope="row">${jiraLink(u.key)}</th><td class="mono">${esc(u.date ?? '—')}</td><td>${outcomeChip(id, u.hit)}</td>
    <td class="mono">${noteText(u.tc)}</td><td>${noteText(u.title)}${u.reason ? `<br><span class="note">${esc(u.reason)}</span>` : ''}</td></tr>`;

const TC_HEAD = ['TC', 'Review day', 'Outcome', 'First call', 'Hand verdict', 'Jira', 'Fails', 'Evidence'];
const DEFECT_HEAD = ['Defect', 'Created', 'Outcome', 'Pipeline TC', 'Summary'];
const unitsTable = (id, pipeline, units, failIndex) => {
  const defect = isDefectMetric(id);
  const head = (defect ? DEFECT_HEAD : TC_HEAD).map((h) => `<th scope="col">${h}</th>`).join('');
  const rows = units.map(defect ? defectRow(id) : tcRow(id, pipeline, failIndex)).join('');
  return `<div class="table-scroll"><table class="data-table mdrill-units"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
};

const foldId = (...parts) => esc(parts.join('|'));
const jobFold = (id, pipeline, count, failIndex) => (j) => `<details class="mdrill-job" data-fold="${foldId('drill', id, pipeline, j.key)}">
    ${levelSummary(esc(j.key), j, count, ' mono')}${unitsTable(id, pipeline, j.units, failIndex)}</details>`;
const pipelineFold = (id, count, failIndex) => (p) => `<details class="mdrill-pipeline" data-fold="${foldId('drill', id, p.key)}">
    ${levelSummary(esc(p.key), p, count)}<div class="mdrill-jobs">${p.jobs.map(jobFold(id, p.key, count, failIndex)).join('')}</div></details>`;

/** id: metric id; drill: its drill or undefined (not loaded yet); count: a count metric. */
export const metricDrill = (id, drill, { count = false, failIndex = null } = {}) => {
  if (!drill) return '<p class="note mdrill-wait">The breakdown by pipeline loads with the tab.</p>';
  if (!drill.pipelines.length) return '<p class="note">Nothing behind this in the span.</p>';
  const unit = isDefectMetric(id) ? 'defect' : 'TC';
  return `<div class="mdrill" role="group" aria-label="By pipeline, job and ${unit}">
    <p class="mdrill-head"><span>Pipeline → job → ${unit}</span><span>${count ? 'Count' : 'Rate'}</span></p>
    ${drill.pipelines.map(pipelineFold(id, count, failIndex)).join('')}</div>`;
};

/** /api/tc-fail-frequency body → Map "pipeline|tc" → entry. */
export const failIndexOf = (body) => new Map((body?.entries ?? []).map((e) => [`${e.pipeline}|${e.tcId}`, e]));
