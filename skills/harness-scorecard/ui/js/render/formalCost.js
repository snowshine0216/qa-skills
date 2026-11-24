// "Where the extra goes" (SPEC-scorecard-formal-tab §3): a stacked bar per plan run, one segment per step,
// the model steps (model-author, model-run, coverage) grouped and highlighted; a USD · tokens · AI time
// toggle (radio inputs; formal.css shows the chosen measure, no script). Owner time sits in its own bar:
// the review gate's wall time beside the minutes the owner reported. Below, the side by side of plans with
// the same key, with and without a model. Pure HTML + inline SVG.
import { compactCount, duration, esc, pct, usd } from '../format.js';
import { NOT_RECORDED, barRow, empty, figure, isNum, legend, minutes, notRecorded, num, stackedSvg, tableFallback } from './formalSvg.js';
import { sideBySide, sideTable } from './formalSide.js';

const GATE = 'owner-review';
export const MEASURES = [
  { key: 'usd', field: 'usd', label: 'USD', fmt: (v) => usd(v), unit: '' },
  { key: 'tokens', field: 'tokens', label: 'tokens', fmt: (v) => compactCount(v), unit: ' tokens' },
  { key: 'ai', field: 'aiMs', label: 'AI time', fmt: (v) => duration(v), unit: '' },
];
const MODEL_CLS = { 'model-author': 'fv-model-1', 'model-run': 'fv-model-2', coverage: 'fv-model-3' };

// The model steps sit together where the first one ran; the other steps keep their trace order.
const grouped = (steps) => {
  const work = steps.filter((s) => s.name !== GATE);
  const first = work.findIndex((s) => s.model);
  if (first < 0) return work;
  const rest = work.filter((s) => !s.model);
  const before = work.slice(0, first).filter((s) => !s.model);
  return [...before, ...work.filter((s) => s.model), ...rest.slice(before.length)];
};

const parts = (run, m) => grouped(run.steps).map((s, i) => ({
  value: s[m.field], cls: s.model ? MODEL_CLS[s.name] : `fv-step-${i % 2 ? 'b' : 'a'}`, data: { model: String(s.model), step: s.name },
  label: `${s.name}${s.model ? ' (model step)' : ''}: ${isNum(s[m.field]) ? m.fmt(s[m.field]) : NOT_RECORDED}`,
}));

const shareText = (run, m) => {
  const part = run.model[m.field];
  const whole = run.totals[m.field];
  if (run.stepsFrom !== 'trace') return 'steps not recorded (no stage trace)';
  if (!isNum(part) || !isNum(whole) || whole <= 0) return `Model steps ${NOT_RECORDED}`;
  return `Model steps ${m.fmt(part)} of ${m.fmt(whole)}${m.unit} (${pct(part / whole)})`;
};

const runBar = (m, scale) => (run) => {
  const bar = run.stepsFrom === 'trace' ? parts(run, m) : [{ value: run.totals[m.field], cls: 'fv-step-a', data: { model: 'false', step: 'steps not recorded' }, label: 'steps not recorded' }];
  return barRow(run.folder, stackedSvg(bar, { label: `${run.folder} ${m.label} by step: ${bar.map((p) => p.label).join('; ')}`, scale }), esc(shareText(run, m)));
};

const measureBlock = (runs) => (m, i) => {
  const scale = Math.max(...runs.map((r) => r.totals[m.field] ?? 0), 0) || undefined;
  return `<div class="fv-measure fv-measure-${m.key}" data-measure="${m.key}"${i ? '' : ' data-default="true"'}>${runs.map(runBar(m, scale)).join('')}</div>`;
};

const toggle = (id) => `<fieldset class="fv-toggle"><legend>Measure</legend>
    ${MEASURES.map((m, i) => `<label><input type="radio" name="${id}-measure" value="${m.key}"${i ? '' : ' checked'}> ${esc(m.label)}</label>`).join('')}
  </fieldset>`;

const ownerRow = (run) => {
  const gateMin = isNum(run.gateWaitMs) ? run.gateWaitMs / 60_000 : null;
  const scale = Math.max(gateMin ?? 0, run.ownerMinutes ?? 0) || undefined;
  const bars = [
    barRow('Gate open', stackedSvg(isNum(gateMin) ? [{ value: gateMin, cls: 'fv-gate', label: `gate open ${minutes(run.gateWaitMs)}` }] : [], { label: `${run.folder} review gate wall time: ${minutes(run.gateWaitMs)}`, scale }), isNum(gateMin) ? `gate open ${minutes(run.gateWaitMs)}` : notRecorded()),
    barRow('Reported', stackedSvg(isNum(run.ownerMinutes) ? [{ value: run.ownerMinutes, cls: 'fv-minutes', label: `reported ${run.ownerMinutes} min` }] : [], { label: `${run.folder} owner-reported review minutes: ${num(run.ownerMinutes, ' min')}`, scale }), isNum(run.ownerMinutes) ? `reported ${num(run.ownerMinutes)} min` : notRecorded()),
  ];
  return `<div class="fv-owner-run"><h4>${esc(run.folder)}</h4>${bars.join('')}</div>`;
};

const stepRows = (runs) => runs.flatMap((r) => r.steps.map((s) => [
  `${esc(r.folder)}: ${esc(s.name)}`, s.model ? 'yes' : 'no', isNum(s.usd) ? usd(s.usd) : NOT_RECORDED, isNum(s.tokens) ? num(s.tokens) : NOT_RECORDED,
  isNum(s.aiMs) ? duration(s.aiMs) : NOT_RECORDED, isNum(s.gateWaitMs) && s.gateWaitMs > 0 ? minutes(s.gateWaitMs) : '',
]));

const LEGEND = [
  { cls: 'fv-model-1', label: 'model-author' }, { cls: 'fv-model-2', label: 'model-run' }, { cls: 'fv-model-3', label: 'coverage' },
  { cls: 'fv-step-a', label: 'other steps (alternating)' }, { cls: 'fv-gate', label: 'review gate open' }, { cls: 'fv-minutes', label: 'owner-reported minutes' },
];

export const formalCostVisual = (formal) => {
  const runs = formal?.planRuns ?? [];
  const side = formal?.sideBySide ?? [];
  if (!runs.length && !side.length) return empty('No qa-test-plan run with a recorded cost in this span.');
  const body = `${runs.length ? `${toggle('fv-cost')}${legend(LEGEND, 'Step colours')}<div class="fv-runs">${MEASURES.map(measureBlock(runs)).join('')}</div>
    <div class="fv-owner"><h3 class="fv-sub">Owner time</h3>${runs.map(ownerRow).join('')}</div>` : empty('No qa-test-plan run with a recorded cost in this span.')}
    ${sideBySide(side)}`;
  const tables = `${tableFallback('Cost by step per plan run', ['Step', 'Model step', 'USD', 'Tokens', 'AI time', 'Gate wait'], stepRows(runs))}${sideTable(side)}`;
  return figure('fv-cost', 'Cost by step per plan run, owner time and the side by side', body, tables,
    'Bars of one measure share a scale. Gate wall time is an upper bound: the owner may be away.');
};
