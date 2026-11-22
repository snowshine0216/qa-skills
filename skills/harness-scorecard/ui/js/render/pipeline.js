// Automation pipeline panels from the TC list (/api/tcs) and day counts (/api/coverage). Pure HTML builders.
import { esc, pct, share, tally } from '../format.js';
import { barList, panel } from './primitives.js';

const TRIAGE_ORDER = ['possible-prod', 'script', 'image', 'env', 'known', 'not-assessed', 'unknown'];
const TRIAGE_LABEL = { 'possible-prod': 'Possible prod', script: 'Script', image: 'Image / baseline', env: 'Env / infra', known: 'Known issue', 'not-assessed': 'Not assessed', unknown: 'Not in a summary' };
const TRIAGE_TONE = { 'possible-prod': 'fail', script: 'accent', 'not-assessed': 'mute', unknown: 'mute' };
const HAND_COLS = [['product', 'Product'], ['hand-pass', 'Hand pass (script)'], ['fallback', 'Fallback']];
const AGREE = { 'possible-prod': 'product', script: 'hand-pass', image: 'hand-pass', env: 'fallback' };

const triagePanel = (tcs) => {
  const counts = tally(tcs, (t) => t.triage);
  const rows = TRIAGE_ORDER.filter((t) => counts[t]).map((t) => ({ label: TRIAGE_LABEL[t], n: counts[t], tone: TRIAGE_TONE[t] ?? 'block' }));
  return panel(`Where ${tcs.length} failed TCs went (Review Bot first call)`, barList(rows, { detail: (r) => pct(share(r.n, tcs.length)), label: 'Triage classes' }));
};

const flipPanel = (tcs) => {
  const checked = tcs.filter((t) => t.hand);
  const triages = TRIAGE_ORDER.filter((tr) => checked.some((t) => t.triage === tr));
  const body = triages.map((tr) => {
    const cells = HAND_COLS.map(([h]) => `<td class="num ${AGREE[tr] === h ? 'agree' : ''}">${checked.filter((t) => t.triage === tr && t.hand === h).length}</td>`).join('');
    return `<tr><th scope="row">${esc(TRIAGE_LABEL[tr])}</th>${cells}<td class="num">${checked.filter((t) => t.triage === tr).length}</td></tr>`;
  }).join('');
  const table = checked.length
    ? `<div class="table-scroll"><table class="matrix"><caption>Rows: Review Bot triage · Columns: Test Bot hand verdict · Highlighted: agreement</caption>
       <thead><tr><th scope="col">Triage</th>${HAND_COLS.map(([, l]) => `<th scope="col" class="num">${l}</th>`).join('')}<th scope="col" class="num">Checked</th></tr></thead><tbody>${body}</tbody></table></div>`
    : '<p class="note">No hand-checked TCs in this range.</p>';
  return panel('Triage vs hand repro (flip matrix)', table);
};

const fallbackPanel = (tcs) => {
  const reasons = tally(tcs.filter((t) => t.hand === 'fallback' || t.triage === 'not-assessed'), (t) => (t.triage === 'not-assessed' ? 'not assessed by Review Bot' : t.fallbackReason ?? 'other'));
  const rows = Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, n, tone: 'block' }));
  return panel(`Fallback by reason (${rows.reduce((s, r) => s + r.n, 0)} TCs undecided)`, rows.length ? barList(rows, { label: 'Fallback reasons' }) : '<p class="note">No fallbacks in this range.</p>');
};

// A later hand revision on the review page proves the first call false (owner rule, 2026-11-14),
// except a revision from Possible prod to Known issue, which is a correct call (owner 2026-11-16).
const revisionPanel = (tcs) => {
  const revised = tcs.filter((t) => t.finalTriage && t.finalTriage !== t.triage);
  const label = (tr) => TRIAGE_LABEL[tr] ?? tr;
  const list = revised.length
    ? `<ul class="revisions">${revised.map((t) => `<li><span class="mono">${esc(t.tc)}</span> · ${esc(t.date)} · ${esc(label(t.triage))} → ${esc(label(t.finalTriage))}</li>`).join('')}</ul>`
    : '<p class="note">No first calls were revised on a review page in this range.</p>';
  return panel(`Revised on the review page (${revised.length})`, list, 'Each revision counts as a false first call: to Possible prod = a missed product issue, away from it = a false prod call. One exception: from Possible prod to Known issue = a correct prod call.');
};

const healthPanel = (dayCounts, filter) => {
  const inRange = dayCounts.filter((d) => (!filter.from || d.date >= filter.from) && (!filter.to || d.date <= filter.to) && Number.isInteger(d.passed) && Number.isInteger(d.jobs))
  const byGroup = inRange.reduce((acc, d) => ({ ...acc, [d.group]: { jobs: (acc[d.group]?.jobs ?? 0) + d.jobs, passed: (acc[d.group]?.passed ?? 0) + d.passed, dates: [...new Set([...(acc[d.group]?.dates ?? []), d.date])] } }), {});
  const rows = Object.entries(byGroup).map(([group, g]) => ({ label: group, n: Math.round(share(g.passed, g.jobs) * 100), tone: 'mute', jobs: g.jobs, days: g.dates.length }));
  return panel('Automation health per view (context, not a quality score)',
    rows.length ? barList(rows, { max: 100, value: (r) => `${r.n}%`, detail: (r) => `${r.jobs} job runs · ${r.days} days`, label: 'Pass rate per view' }) : '<p class="note">No Jenkins day counts in this range.</p>',
    'From the Review Bot pages and summaries; raw Jenkins view dumps only where neither exists.');
};

export const renderPipeline = (tcs, dayCounts, filter) =>
  tcs.length
    ? `<div class="two-col">${triagePanel(tcs)}${flipPanel(tcs)}${revisionPanel(tcs)}${fallbackPanel(tcs)}${healthPanel(dayCounts, filter)}</div>`
    : `<p class="empty" role="status">No pipeline TCs match the current range and filters.</p><div class="two-col">${healthPanel(dayCounts, filter)}</div>`;
