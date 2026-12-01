// Defect verify drilldown, level 3 (SPEC-verify-metrics verify-view): the stages of a defect's runs. Pure HTML +
// inline SVG. One stacked bar per run and measure, one segment per stage, coloured by the owner phase
// (dv-phase-1..7); the unphased "(between steps)" gap is muted; a failed or skipped stage carries a status class
// and says so in its label. A run with no cost (usd null) is a hatched bar reading "cost unavailable", never $0, on
// the cost measures (USD, tokens, AI time come from the record); its wall time still draws by stage.
// The stage table gives each stage's status (as text), cost, time, model · thinking effort and facts; an unavailable
// run's cost cells say so. A bar segment's label names its model · effort too, when the record has one.
import { compactCount, duration, esc, usd } from '../format.js';
import { NOT_RECORDED, barRow, isNum, stackedSvg } from './formalSvg.js';
import { factText } from './fnDefectVerifyFacts.js';
import { clipCell } from './fnDefectVerifyCells.js';
import { modelEffortCell, modelEffortText } from './fnCostStepTickets.js';

export const PHASES = Object.freeze(['Jira read', 'Build inclusion', 'Case plan', 'Case verify', 'Verdict', 'Comment post', 'Apply']);
export const secs = (s) => (isNum(s) ? duration(s * 1000) : NOT_RECORDED);

/** headers, numeric (a Set of header texts) → the <th> cells; a numeric header is right-aligned (class num) like its values. */
export const headCells = (headers, numeric) => headers.map((h) => `<th scope="col"${numeric.has(h) ? ' class="num"' : ''}>${esc(h)}</th>`).join('');

// key: the radio value; stage: the stage field; run: the run field that is its total (else the stages' sum);
// cost: unknown when the run's cost is unavailable.
export const MEASURES = Object.freeze([
  { key: 'usd', stage: 'usd', run: 'usd', label: 'USD', cost: true, fmt: (v) => usd(v) },
  { key: 'tokens', stage: 'tokens', run: null, label: 'tokens', cost: true, fmt: (v) => `${compactCount(v)} tokens` },
  { key: 'ai', stage: 'aiSeconds', run: 'aiSeconds', label: 'AI time', cost: true, fmt: secs },
  { key: 'wall', stage: 'wallSeconds', run: null, label: 'wall time', fmt: secs },
]);

const phaseClass = (stage) => (PHASES.includes(stage.phase) ? `dv-phase-${PHASES.indexOf(stage.phase) + 1}` : 'fr-muted');
const statusClass = (stage) => (['failed', 'skipped'].includes(stage.status) ? ` dv-status-${stage.status}` : '');
const stageHead = (s) => (s.phase ? `${s.phase} (${[s.name, s.status].filter(Boolean).join(', ')})` : [s.name, s.status].filter(Boolean).join(', '));
// A stage's model and effort in the { models, efforts } shape the cost-by-step helpers take.
const modelEffortOf = (s) => ({ models: s.model ? [s.model] : [], efforts: s.effort ? [s.effort] : [] });
const modelSuffix = (s) => {
  const text = modelEffortText(modelEffortOf(s));
  return text === null ? '' : ` · ${text}`;
};
const shown = (v, fmt) => (isNum(v) ? esc(fmt(v)) : `<span class="note">${NOT_RECORDED}</span>`);

const knownSum = (values) => (values.some(isNum) ? values.filter(isNum).reduce((a, b) => a + b, 0) : null);
const runTotal = (run, m) => (m.run ? run[m.run] : knownSum(run.stages.map((s) => s[m.stage])));
export const runLabel = (run) => `${run.date} · ${run.mode}`;

const unavailableSvg = (name) => `<svg class="fv-bar fr-bar-unavailable" viewBox="0 0 100 10" preserveAspectRatio="none" role="img" aria-label="${esc(name)}: cost unavailable" focusable="false"><rect class="fr-hatch" x="0" y="0" width="100" height="10"></rect></svg>`;

const stageParts = (run, m) => {
  if (!run.stages.length) return [{ value: runTotal(run, m), cls: 'fv-step-a', data: { stage: 'stages not recorded' }, label: 'stages not recorded' }];
  return run.stages.map((s) => ({
    value: s[m.stage], cls: `${phaseClass(s)}${statusClass(s)}`, data: { phase: s.phase ?? s.name, stage: s.name },
    label: `${stageHead(s)}: ${isNum(s[m.stage]) ? m.fmt(s[m.stage]) : NOT_RECORDED}${modelSuffix(s)}`,
  }));
};

const valueHtml = (run, main) => `<b>${esc(main)}</b> <small class="mono">${esc(run.id ?? NOT_RECORDED)}</small>`;

const measureRun = (m, scale, key) => (run) => {
  const name = `${key} run ${run.id ?? run.date}`;
  if (run.usd === null && m.cost) return `<div class="dv-run fr-unavailable">${barRow(runLabel(run), unavailableSvg(name), valueHtml(run, 'cost unavailable'))}</div>`;
  const parts = stageParts(run, m);
  const total = runTotal(run, m);
  const svg = stackedSvg(parts, { label: `${name} ${m.label} by stage: ${parts.map((p) => p.label).join('; ')}`, scale });
  return `<div class="dv-run">${barRow(runLabel(run), svg, valueHtml(run, isNum(total) ? m.fmt(total) : NOT_RECORDED))}</div>`;
};

const scaleOf = (values) => Math.max(0, ...values.filter(isNum)) || undefined;

/** defect → one block of run bars per measure (bars of a measure share a scale within the defect). */
export const stageBars = (defect) => MEASURES.map((m) => {
  const scale = scaleOf(defect.runs.map((r) => runTotal(r, m)));
  return `<div class="dv-measure dv-measure-${m.key}" data-measure="${m.key}">${defect.runs.map(measureRun(m, scale, defect.key)).join('')}</div>`;
}).join('');

const statusCell = (s) => {
  if (!s.status) return '<span class="note">—</span>';
  return `<span class="dv-status${statusClass(s)}">${esc(s.status)}</span>`;
};

const UNAVAILABLE = '<span class="note">cost unavailable</span>';
const costCell = (unavailable) => (v, fmt) => (unavailable && !isNum(v) ? UNAVAILABLE : shown(v, fmt));

const stageRow = (unavailable) => (s) => {
  const cost = costCell(unavailable);
  return `<tr><th scope="row">${esc(s.phase ?? s.name)}</th><td class="mono">${esc(s.name)}</td><td>${statusCell(s)}</td>
    <td class="num">${cost(s.usd, usd)}</td><td class="num">${cost(s.tokens, compactCount)}</td><td class="num">${cost(s.aiSeconds, secs)}</td>
    <td class="num">${shown(s.wallSeconds, secs)}</td><td class="dv-model">${modelEffortCell(modelEffortOf(s))}</td>${factText(s.facts) ? clipCell(factText(s.facts)) : '<td><span class="note">—</span></td>'}</tr>`;
};

const STAGE_HEADERS = ['Phase', 'Stage', 'Status', 'USD', 'Tokens', 'AI time', 'Wall time', 'Model · effort', 'Facts'];
const STAGE_NUMERIC = new Set(['USD', 'Tokens', 'AI time', 'Wall time']);

/** run → its stage table, or a one-line note when the record has no stages. */
export const stageTable = (key, run) => {
  const name = `${key} run ${run.id ?? run.date}`;
  if (!run.stages.length) return `<p class="note dv-stages-none">${esc(name)}: ${run.usd === null ? 'cost unavailable, ' : ''}stages not recorded</p>`;
  return `<div class="table-scroll"><table class="data-table dv-stages"><caption class="note">Stages of ${esc(name)} (${esc(runLabel(run))})</caption>
    <thead><tr>${headCells(STAGE_HEADERS, STAGE_NUMERIC)}</tr></thead>
    <tbody>${run.stages.map(stageRow(run.usd === null)).join('')}</tbody></table></div>`;
};
