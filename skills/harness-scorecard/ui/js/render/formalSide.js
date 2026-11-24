// The side by side of plans with the same feature key, with and without a model (SPEC-scorecard-formal-tab
// §3; the pilot: BCIN-6386 vs BCIN-6386-formal): cases, questions, alignment rows, USD and AI time. Paired
// bars per measure, scaled to the larger known value of the pair. Pure HTML + inline SVG.
import { duration, esc, usd, whole } from '../format.js';
import { NOT_RECORDED, barRow, isNum, notRecorded, stackedSvg, tableFallback } from './formalSvg.js';

const FIELDS = [
  { key: 'cases', label: 'Cases', fmt: (v) => whole(v), note: 'frozen AI draft' },
  { key: 'questions', label: 'Questions', fmt: (v) => whole(v), note: 'distinct Qn ids' },
  { key: 'alignmentRows', label: 'Alignment rows', fmt: (v) => whole(v), note: 'briefing table' },
  { key: 'usd', label: 'USD', fmt: (v) => usd(v), note: 'plan run' },
  { key: 'aiMs', label: 'AI time', fmt: (v) => duration(v), note: 'plan run' },
];

const planName = (p) => `${p.folder} (${p.hasModel ? 'with model' : 'no model'})`;
const valueText = (f, v) => (isNum(v) ? `<b>${esc(f.fmt(v))}</b>` : notRecorded());

const fieldBlock = (plans) => (f) => {
  const scale = Math.max(...plans.map((p) => (isNum(p[f.key]) ? p[f.key] : 0)), 0) || undefined;
  const rows = plans.map((p) => barRow(p.folder, stackedSvg(isNum(p[f.key]) ? [{ value: p[f.key], cls: p.hasModel ? 'fv-with-model' : 'fv-no-model', label: `${f.label}: ${f.fmt(p[f.key])}` }] : [],
    { label: `${planName(p)} ${f.label}: ${isNum(p[f.key]) ? f.fmt(p[f.key]) : NOT_RECORDED}`, scale }), valueText(f, p[f.key])));
  return `<div class="fv-side-field"><h4>${esc(f.label)} <small>${esc(f.note)}</small></h4>${rows.join('')}</div>`;
};

const group = (g) => `<div class="fv-side-group"><h3 class="fv-sub">${esc(g.key)}: with and without a model</h3>
    <p class="note">${g.plans.map((p) => esc(planName(p))).join(' · ')}</p>
    <div class="fv-side-grid">${FIELDS.map(fieldBlock(g.plans)).join('')}</div></div>`;

export const sideBySide = (groups) => (groups.length ? `<div class="fv-side">${groups.map(group).join('')}</div>` : '');

const cell = (f, v) => (isNum(v) ? esc(f.fmt(v)) : NOT_RECORDED);
export const sideTable = (groups) => (groups.length
  ? groups.map((g) => tableFallback(`${g.key}: with and without a model`, ['Measure', ...g.plans.map(planName)], FIELDS.map((f) => [esc(f.label), ...g.plans.map((p) => cell(f, p[f.key]))]))).join('')
  : '');
