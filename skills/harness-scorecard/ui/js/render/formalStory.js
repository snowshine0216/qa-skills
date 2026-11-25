// The counterexample storyboard (SPEC formal-integration S3): for each broken feature rule and reach target of the
// latest check run, its shortest path as a strip of numbered step cards (step text → resulting state) that wraps
// on a narrow screen; the last card is the breaking state. Pure HTML.
import { esc, plural } from '../format.js';
import { NOT_RECORDED, empty, figure, isNum, notRecorded, planTitle, tableFallback } from './formalSvg.js';
import { kindText } from './formalRuleBoard.js';

const stepsText = (s) => (isNum(s.steps) ? `breaks in ${plural(s.steps, 'step')}` : 'steps not recorded');
const breakText = (s) => (s.kind === 'reach' ? 'the target is reached here' : 'the rule breaks here');

const startCard = (s) => `<li class="fv-card fv-card-start"><span class="fv-card-k">0</span><span class="fv-card-state">${s.start ? esc(s.start) : notRecorded('start state not recorded')}</span><span class="fv-card-note">start</span></li>`;

const stepCard = (s) => (p, i) => {
  const last = i === s.path.length - 1;
  return `<li class="fv-card${last ? ' fv-card-break' : ''}"><span class="fv-card-k">${i + 1}</span>
    <span class="fv-card-step">${esc(p.step)}</span>
    <span class="fv-card-state"><span aria-hidden="true">→ </span><span class="visually-hidden">then: </span>${p.state ? esc(p.state) : notRecorded('state not recorded')}</span>
    ${last ? `<b class="fv-card-note">${breakText(s)}</b>` : ''}</li>`;
};

const strip = (s) => {
  if (!s.path) return `<p>${notRecorded('path not recorded (the check run has no out/report.md path for it)')}</p>`;
  const label = `${s.name}: ${isNum(s.steps) ? plural(s.steps, 'step') : 'steps not recorded'} from ${s.start ?? NOT_RECORDED}`;
  return `<ol class="fv-strip" aria-label="${esc(label)}">${startCard(s)}${s.path.map(stepCard(s)).join('')}</ol>`;
};

const story = (s) => `<section class="fv-story">
    <h4><code>${esc(s.name)}</code> <small>${esc([kindText(s.kind), stepsText(s), s.wentTo ? `went to ${s.wentTo}` : 'not in the Results table'].join(' · '))}</small></h4>
    ${s.plain ? `<p class="fv-story-plain">${esc(s.plain)}</p>` : ''}
    ${strip(s)}
  </section>`;

const planBlock = (plan) => {
  const stories = plan.model?.stories ?? [];
  const body = stories.length ? stories.map(story).join('') : `<p class="note">No broken feature rule or reach target in the latest check run.</p>`;
  return `<div class="fv-stories">${planTitle(plan.folder)}${body}</div>`;
};

const tableRows = (plans) => plans.flatMap((p) => (p.model?.stories ?? []).flatMap((s) => (s.path
  ? [[esc(s.name), '0', 'start', esc(s.start ?? NOT_RECORDED)], ...s.path.map((x, i) => [esc(s.name), String(i + 1), esc(x.step), esc(x.state ?? NOT_RECORDED)])]
  : [[esc(s.name), NOT_RECORDED, NOT_RECORDED, NOT_RECORDED]])));

export const formalStoryVisual = (formal) => {
  const plans = formal?.plans ?? [];
  if (!plans.length) return empty('No plan with a behavior model in this span.');
  return figure('fv-story', 'Shortest break paths: each broken feature rule and reach target, step by step',
    plans.map(planBlock).join(''),
    tableFallback('Shortest break paths', ['Rule', 'Step', 'Action', 'Resulting state'], tableRows(plans)),
    'From the latest check run\'s report.md. Base rule breaks go to the base backlog and are not drawn here.');
};
