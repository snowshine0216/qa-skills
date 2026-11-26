// The walks summary (SPEC formal-integration S3): when formal/walks.json exists, the walks, their total steps and
// the arrows they cover of the target (a bar on one scale), and a collapsible list per walk; else "not recorded".
// Pure HTML + inline SVG.
import { esc, plural, whole } from '../format.js';
import { NOT_RECORDED, barRow, empty, figure, isNum, notRecorded, planTitle, stackedSvg, tableFallback, tileList } from './formalSvg.js';

const targetText = (w) => (w.target === 'all' ? 'arrows' : 'case arrows');
const coveredText = (w) => (isNum(w.coveredArrows) && isNum(w.targetArrows) ? `${whole(w.coveredArrows)} of ${whole(w.targetArrows)} ${targetText(w)}` : null);
const fixtureText = (walk) => walk.fixture.map((f) => `${f.path} = ${f.value}`).join(', ');

const coverageBar = (w) => {
  const text = coveredText(w);
  if (!text) return '';
  const svg = stackedSvg([{ value: w.coveredArrows, cls: 'fv-covered', label: `${text} covered` }], { label: `Arrows covered by the walks: ${text}`, scale: Math.max(w.targetArrows, 1) });
  return barRow('Arrows covered', svg, `<b>${esc(text)}</b>`);
};

const stepItem = (s) => `<li><span>${esc(s.step)}</span> <span aria-hidden="true">→</span><span class="visually-hidden">then:</span> <span>${esc(s.to)}</span>
    ${s.newArrow ? '<span class="chip fv-new-arrow">new arrow</span>' : ''}${s.case ? ` <span class="chip chip-model">${esc(s.case)}</span>` : ''}</li>`;

const summaryText = (walk) => [plural(walk.stepCount, 'step'), plural(walk.newArrows, 'new arrow'), walk.cases.join(', ') || 'no case',
  `start ${walk.start ?? NOT_RECORDED}`, fixtureText(walk)].filter(Boolean).join(' · ');

const walkItem = (walk) => `<details class="fv-walk"><summary><b>${esc(walk.id)}</b> <span class="note">${esc(summaryText(walk))}</span></summary>
    <ol class="fv-walk-steps">${walk.steps.map(stepItem).join('')}</ol></details>`;

const uncoveredList = (w) => (w.uncovered.length
  ? `<details class="fv-walk"><summary>${plural(w.uncovered.length, 'target arrow')} no walk covers</summary><ul class="fv-walk-steps">${w.uncovered.map((a) => `<li>${esc(`${a.from} → ${a.step} → ${a.to}`)}</li>`).join('')}</ul></details>`
  : '');

const planBlock = (plan) => {
  const w = plan.model?.walks ?? null;
  if (!w) return `<div class="fv-walks">${planTitle(plan.folder)}<p>${notRecorded('walks not recorded (no formal/walks.json)')}</p></div>`;
  return `<div class="fv-walks">${planTitle(plan.folder)}
    ${tileList([['Walks', whole(w.walks)], ['Total steps', whole(w.steps)], ['Arrows covered', coveredText(w) && esc(coveredText(w))], ['Step limit', isNum(w.maxSteps) ? `${whole(w.maxSteps)} per walk` : null]])}
    ${coverageBar(w)}
    <div class="fv-walk-list">${w.list.map(walkItem).join('')}${uncoveredList(w)}</div>
  </div>`;
};

const walkRow = (prefix) => (walk) => [esc(`${prefix}${walk.id}`), String(walk.stepCount), String(walk.newArrows), esc(walk.cases.join(', ') || 'none'), esc(walk.start ?? NOT_RECORDED), esc(fixtureText(walk) || 'none')];

const table = (plans) => {
  const withWalks = plans.filter((p) => p.model?.walks);
  if (!withWalks.length) return tableFallback('Test walks', ['Plan', 'Walks'], plans.map((p) => [esc(p.folder), NOT_RECORDED]));
  const prefix = (p) => (plans.length > 1 ? `${p.folder}: ` : '');
  return tableFallback('Test walks', ['Walk', 'Steps', 'New arrows', 'Cases', 'Start', 'Fixture'], withWalks.flatMap((p) => p.model.walks.list.map(walkRow(prefix(p)))));
};

export const formalWalkListVisual = (formal) => {
  const plans = formal?.plans ?? [];
  if (!plans.length) return empty('No plan with a behavior model in this span.');
  return figure('fv-walks', 'Test walks: the fewest short walks through the model that cover the target arrows',
    plans.map(planBlock).join(''), table(plans),
    'From formal/walks.json (qa-test-plan model-walks.mjs). A new arrow is the first time a walk covers it.');
};
