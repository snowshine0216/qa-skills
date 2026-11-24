// "What TLA+ did" (SPEC-scorecard-formal-tab §3): one funnel per model plan, as horizontal bars: distinct
// states → arrows → covered, not tested, unmapped → results → where they went. Each bar is scaled within
// its own unit (states, arrows, results), so no bar compares across units. Beside it: TLC machine time and
// the able-to-fail outcome. Pure HTML + inline SVG.
import { duration, esc, plural } from '../format.js';
import { NOT_RECORDED, barRow, empty, figure, isNum, legend, notRecorded, num, stackedSvg, tableFallback } from './formalSvg.js';

const PLACES = [
  { key: 'question', short: 'Q', long: 'Went to a question', cls: 'fv-place-question' },
  { key: 'alignment', short: 'Align', long: 'Went to an alignment row', cls: 'fv-place-alignment' },
  { key: 'case', short: 'TC', long: 'Went to a case', cls: 'fv-place-case' },
  { key: 'backlog', short: 'BG', long: 'Went to a BG row', cls: 'fv-place-backlog' },
  { key: 'none', short: 'none', long: 'Went nowhere', cls: 'fv-place-none' },
];

const ABLE_TEXT = {
  'broke-feature-rule': (rules) => `Able to fail: the able-to-fail run broke ${rules.join(', ')}`,
  'broke-only-base-rules': () => 'Able to fail: no. The able-to-fail run broke only base rules',
  'broke-nothing': () => 'Able to fail: no. The able-to-fail run broke no rule',
  'base-rules-unknown': () => 'Able to fail: not recorded (the record predates featureRulesBroken and the base cfg was not read)',
  'no-able-to-fail-run': () => 'Able to fail: not recorded (no able-to-fail run)',
};

const statesRow = (f) => barRow('Distinct states', stackedSvg(isNum(f.states) ? [{ value: f.states, cls: 'fv-states', label: `${num(f.states)} distinct states` }] : [], { label: `Distinct states: ${num(f.states)}` }),
  isNum(f.states) ? `<b>${num(f.states)}</b> <small>${isNum(f.statesGenerated) ? `of ${num(f.statesGenerated)} generated` : ''}</small>` : notRecorded());

const arrowParts = (f) => [
  { value: f.covered, cls: 'fv-covered', label: `${num(f.covered)} covered by a case` },
  { value: f.notTested, cls: 'fv-not-tested', label: `${num(f.notTested)} not tested` },
  { value: f.unmapped, cls: 'fv-unmapped', label: `${num(f.unmapped)} unmapped` },
];

const arrowsRow = (f) => barRow('Arrows', stackedSvg(isNum(f.arrows) ? arrowParts(f) : [], { label: `Arrows: ${num(f.arrows)}; ${arrowParts(f).map((p) => p.label).join(', ')}`, scale: isNum(f.arrows) ? f.arrows : undefined }),
  isNum(f.arrows) ? `<b>${num(f.arrows)} arrows</b> <small>${esc(`${num(f.covered)} covered · ${num(f.notTested)} not tested · ${num(f.unmapped)} unmapped`)}</small>` : notRecorded());

const wentParts = (f) => PLACES.map((p) => ({ value: f.went[p.key], cls: p.cls, label: `${p.long}: ${f.went[p.key]}` }));
const resultsRow = (f) => barRow('Results', stackedSvg(wentParts(f), { label: `${plural(f.results, 'result')}: ${wentParts(f).map((p) => p.label).join(', ')}` }),
  `<b>${plural(f.results, 'result')}</b> <small>${esc(PLACES.map((p) => `${p.short} ${f.went[p.key]}`).join(' · '))}</small>`);

const machineText = (tlc) => (isNum(tlc.machineMs) ? `${duration(tlc.machineMs)} over ${plural(tlc.runs, 'TLC run')}` : `TLC machine time ${NOT_RECORDED}`);
const coverageText = (tlc) => (isNum(tlc.coverageMs) ? ` · coverage check ${duration(tlc.coverageMs)}` : '');

const planBlock = (plan) => `<div class="fv-plan">
    <h3 class="fv-plan-title">${esc(plan.folder)}</h3>
    <div class="fv-funnel">${statesRow(plan.funnel)}${arrowsRow(plan.funnel)}${resultsRow(plan.funnel)}</div>
    <dl class="fv-facts">
      <div><dt>TLC machine time</dt><dd>${esc(machineText(plan.tlc))}${esc(coverageText(plan.tlc))}</dd></div>
      <div><dt>Able to fail</dt><dd>${esc(ABLE_TEXT[plan.tlc.ableToFail.code](plan.tlc.ableToFail.rules))}</dd></div>
    </dl>
  </div>`;

const cell = (v) => (isNum(v) ? num(v) : NOT_RECORDED);
const tableRows = (plans) => plans.flatMap((p) => {
  const f = p.funnel;
  const prefix = plans.length > 1 ? `${esc(p.folder)}: ` : '';
  return [
    [`${prefix}Distinct states`, cell(f.states)], [`${prefix}Arrows`, cell(f.arrows)], [`${prefix}Covered by a case`, cell(f.covered)],
    [`${prefix}Not tested`, cell(f.notTested)], [`${prefix}Unmapped`, cell(f.unmapped)], [`${prefix}Results`, cell(f.results)],
    ...PLACES.map((pl) => [`${prefix}${pl.long}`, cell(f.went[pl.key])]),
  ];
});

// The stripes "unmapped" arrows are filled with (formal.css .fv-unmapped): one definition per page.
const HATCH = '<svg class="fv-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><pattern id="fv-hatch" patternUnits="userSpaceOnUse" width="1.6" height="10"><rect class="fv-hatch-line" x="0" y="0" width="0.7" height="10"></rect></pattern></defs></svg>';

const LEGEND = [
  { cls: 'fv-states', label: 'states' }, { cls: 'fv-covered', label: 'covered' }, { cls: 'fv-not-tested', label: 'not tested' }, { cls: 'fv-unmapped', label: 'unmapped (striped)' },
  ...PLACES.map((p) => ({ cls: p.cls, label: p.short === 'none' ? 'went nowhere (outlined)' : `to ${p.short}` })),
];

export const formalTlaVisual = (formal) => {
  const plans = formal?.plans ?? [];
  if (!plans.length) return empty('No plan with a behavior model in this span.');
  return figure('fv-tla', 'TLA+ funnel per plan: states, arrows, coverage, results and where they went',
    `${HATCH}${legend(LEGEND, 'Funnel colours')}${plans.map(planBlock).join('')}`,
    tableFallback('TLA+ funnel per plan', ['Stage', 'Value'], tableRows(plans)),
    'Each bar is scaled within its own unit: states, arrows, results.');
};
