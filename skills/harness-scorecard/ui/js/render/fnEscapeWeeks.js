// New feature test → "Escapes by week" (SPEC-stage-3 §6). Pure HTML from /api/functions → escapes:
// escape recall by created week, a stacked bar of confirmed escapes by the step they slipped through
// and, once a codebook is signed, a second table of stacked bars by code (weeklyByCode).
// Plain HTML/CSS bars (no chart library); each bar carries its counts as an aria-label.
import { esc, pct } from '../format.js';

// Missed-at steps in the order the pipeline runs them; colors are --step-* tokens (tokens.css).
export const STEP_WORDS = Object.freeze({
  plan: 'Not in the plan', run: 'Run passed or skipped it', misclassified: 'Run misclassified it',
  filing: 'Found but not filed', 'out-of-reach': 'Out of reach', 'not-given': 'Not given',
});
const STEP_SERIES = Object.keys(STEP_WORDS).map((key) => ({ key, words: STEP_WORDS[key], cls: `step-${key}` }));

// Codes cycle five colors (function.css code-c0..c4); code-retired and not-coded have their own.
const CODE_COLORS = 5;
const codeSeries = (codes) => [
  ...codes.map((c, i) => ({ key: c.code, words: c.label, cls: `code-c${i % CODE_COLORS}` })),
  { key: 'code-retired', words: 'Code retired', cls: 'code-retired' },
  { key: 'not-coded', words: 'Not coded', cls: 'code-not-coded' },
];

const totalOf = (series, counts) => series.reduce((sum, s) => sum + (counts[s.key] ?? 0), 0);
const plural = (n) => `${n} confirmed escape${n === 1 ? '' : 's'}`;

const barLabel = (week, series, counts) => {
  const total = totalOf(series, counts);
  if (!total) return `Week of ${week}: no confirmed escapes`;
  const parts = series.filter((s) => counts[s.key]).map((s) => `${s.words} ${counts[s.key]}`);
  return [`Week of ${week}: ${plural(total)}`, ...parts].join(' · ');
};

// Segment widths are shares of the busiest week, so bars compare across weeks.
const widthOf = (n, max) => `${Math.round((n / max) * 1000) / 10}%`;
const stackBar = (week, series, counts, max) => {
  const segments = series.filter((s) => counts[s.key])
    .map((s) => `<span class="step-seg ${s.cls}" style="width:${widthOf(counts[s.key], max)}"></span>`).join('');
  return `<div class="step-bar-cell"><div class="step-bar" role="img" aria-label="${esc(barLabel(week, series, counts))}">${segments}</div><span class="step-total">${totalOf(series, counts)}</span></div>`;
};
const busiest = (series, rows) => Math.max(1, ...rows.map((counts) => totalOf(series, counts)));

const legend = (label, series) => `<ul class="legend step-legend" aria-label="${esc(label)}">${series
  .map((s) => `<li><i class="${s.cls}" aria-hidden="true"></i>${esc(s.words)}</li>`).join('')}</ul>`;
export const stepLegend = () => legend('Missed at', STEP_SERIES);

const recallText = ({ k, n, pending }) => {
  const rate = n ? pct(k / n) : '—';
  const waiting = pending ? ` <span class="note">· ${pending} pending</span>` : '';
  return `<span class="num-k">${k ?? '—'}/${n ?? '—'}</span> <b>${rate}</b>${waiting}`;
};

const weekRow = (max) => (w) => `<tr><th scope="row" class="mono">${esc(w.week)}</th><td>${recallText(w.recall)}</td><td>${stackBar(w.week, STEP_SERIES, w.byStep, max)}</td></tr>`;

export const weeklyTable = (weekly) => {
  if (!weekly.length) return '<p class="empty">No escapes or AI-found defects in this span.</p>';
  const max = busiest(STEP_SERIES, weekly.map((w) => w.byStep));
  return `${stepLegend()}<div class="table-scroll"><table class="escape-weeks">
    <thead><tr><th scope="col">Week of</th><th scope="col">Escape recall</th><th scope="col">Confirmed escapes by missed at</th></tr></thead>
    <tbody>${weekly.map(weekRow(max)).join('')}</tbody></table></div>`;
};

// weeklyByCode: null until a codebook is signed; then the same weeks, counts per code.
export const weeklyByCodeTable = (weeklyByCode, codes = []) => {
  if (!weeklyByCode?.length) return '';
  const series = codeSeries(codes);
  const max = busiest(series, weeklyByCode.map((w) => w.byCode));
  const row = (w) => `<tr><th scope="row" class="mono">${esc(w.week)}</th><td>${stackBar(w.week, series, w.byCode, max)}</td></tr>`;
  return `<h3 class="sub-head" id="h-escape-codes">Escapes by week and code</h3>
    ${legend('Code', series)}<div class="table-scroll"><table class="escape-weeks escape-codes">
    <thead><tr><th scope="col">Week of</th><th scope="col">Confirmed escapes by code</th></tr></thead>
    <tbody>${weeklyByCode.map(row).join('')}</tbody></table></div>`;
};
