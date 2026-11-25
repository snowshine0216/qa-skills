// The coverage heatmap (SPEC formal-integration S3): one block per model plan. With a comparison, a switch reads the
// old plan at its freeze (default) or final; each mode has its own summary tiles and grid (formalHeatmapGrid.js),
// shown by CSS :has() so no script runs. Without one, arrows are just covered or not tested. Pure HTML + SVG.
import { esc, whole } from '../format.js';
import { STATUS, heatmapGrid } from './formalHeatmapGrid.js';
import { empty, figure, legend, notRecorded, planTitle, slug, tableFallback, tileList } from './formalSvg.js';

const MODE_TEXT = { frozen: 'at freeze', final: 'final' };
const COMPARED = ['both', 'model', 'old', 'neither'];
const PLAIN = ['covered', 'not-tested'];

const tilesOf = (map, mode) => {
  const t = map.tiles[mode];
  if (mode === 'plain') return tileList([['Arrows', whole(t.arrows)], ['Covered by a case', whole(t.covered)], ['Not tested', whole(t['not-tested'])]]);
  return tileList([
    ['Arrows', whole(t.arrows)], ['Model plan covers', whole(t.model)], [`${map.compare.against} covers`, `${whole(t.old)} <small>${MODE_TEXT[mode]}</small>`],
    ['Both plans', whole(t.both)], ['Neither plan', whole(t.neither)],
  ]);
};

const toggle = (folder, against) => `<fieldset class="fv-toggle"><legend>Old plan ${esc(against)}</legend>
    ${['frozen', 'final'].map((m) => `<label><input type="radio" name="fv-hm-${esc(slug(folder))}" value="${m}"${m === 'frozen' ? ' checked' : ''}>${MODE_TEXT[m]}</label>`).join('')}
  </fieldset>`;

const compareNote = (c) => (c
  ? `Old plan ${c.against}${c.at ? `, compared ${c.at.slice(0, 10)}` : ''}: an arrow counts when an old case step exercises it (formal/compare.json, a judgement).${c.unmatched ? ` ${c.unmatched} of its arrows match no model arrow.` : ''}`
  : 'no old-plan comparison recorded (formal/compare.json): each arrow is covered by a case or not tested.');

const planBlock = (plan) => {
  const map = plan.model?.heatmap ?? null;
  if (!map) return `<div class="fv-hm-plan">${planTitle(plan.folder)}<p>${notRecorded('arrows not recorded (no model/coverage.md arrow table)')}</p></div>`;
  const keys = map.compare ? COMPARED : PLAIN;
  return `<div class="fv-hm-plan">${planTitle(plan.folder)}
    <div class="fv-hm-controls">${map.compare ? toggle(plan.folder, map.compare.against) : ''}${legend(keys.map((k) => ({ cls: STATUS[k].cls, label: STATUS[k].label })), 'Arrow colours')}</div>
    <p class="note">${esc(compareNote(map.compare))}</p>
    ${map.modes.map((m) => `<div class="fv-hm-mode fv-hm-mode-${m}">${tilesOf(map, m)}${heatmapGrid(map, m)}</div>`).join('')}
  </div>`;
};

const modelCover = (a) => (a.cases.length ? a.cases.join(', ') : `Not tested: ${a.notTested}`);
const oldCover = (a, frozenOnly) => (a.old && (!frozenOnly || a.old.frozen) ? a.old.cases ?? 'exercised' : 'not exercised');

const tableRows = (plans) => plans.flatMap((p) => (p.model?.heatmap?.arrows ?? []).map((a) => [
  esc(`${plans.length > 1 ? `${p.folder} ` : ''}${a.n}`), esc(a.from), esc(a.step), esc(a.to), esc(modelCover(a)),
  ...(p.model.heatmap.compare ? [esc(oldCover(a, true)), esc(oldCover(a, false))] : []),
]));

export const formalHeatmapVisual = (formal) => {
  const plans = formal?.plans ?? [];
  if (!plans.length) return empty('No plan with a behavior model in this span.');
  const compared = plans.some((p) => p.model?.heatmap?.compare);
  const headers = ['#', 'From', 'Step', 'To', 'Model plan', ...(compared ? ['Old plan at freeze', 'Old plan final'] : [])];
  return figure('fv-heatmap', 'Model arrows by start state and step: which plan tests each',
    plans.map(planBlock).join(''),
    tableFallback('Model arrows and the plans that test them', headers, tableRows(plans)),
    'One square per arrow (a different resulting state). Hover a square for its cases or its reason. Totals count arrows.');
};
