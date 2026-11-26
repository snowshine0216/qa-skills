// The rule board (SPEC formal-integration S3): one row per model rule of each plan: its name, its plain words (the
// comment above it in the .tla), its kind (feature rule, base rule, reach target), its result (holds over N states,
// breaks in N steps, not checked) and where it went (the coverage.md Results table). Kinds are told apart by a
// swatch and a word; results by words only, never a pass/fail colour. Pure HTML.
import { esc, plural, whole } from '../format.js';
import { NOT_RECORDED, empty, figure, isNum, legend, notRecorded, planTitle, tableFallback } from './formalSvg.js';

export const KINDS = {
  feature: { label: 'feature rule', cls: 'fv-rk-feature' },
  base: { label: 'base rule', cls: 'fv-rk-base' },
  reach: { label: 'reach target', cls: 'fv-rk-reach' },
};
const NOT_PLACED = 'not in the Results table';
const HELD = 'nothing to place (it holds)';
const placeText = (r) => (r.result.code === 'holds' ? HELD : NOT_PLACED);

export const kindText = (kind) => KINDS[kind]?.label ?? 'kind not recorded';

export const resultText = (result) => {
  if (result.code === 'breaks') return isNum(result.steps) ? `breaks in ${plural(result.steps, 'step')}` : 'breaks (steps not recorded)';
  if (result.code === 'holds') return isNum(result.states) ? `holds over ${whole(result.states)} states` : 'holds (states not recorded)';
  return result.code === 'not-checked' ? 'not checked' : 'result not recorded';
};

const kindChip = (kind) => `<span class="chip fv-kind">${KINDS[kind] ? `<i class="fv-swatch ${KINDS[kind].cls}" aria-hidden="true"></i>` : ''}${esc(kindText(kind))}</span>`;

const ruleRow = (r) => `<article class="fv-rule fv-rule-${esc(r.result.code ?? 'unknown')}">
    <div class="fv-rule-name"><code>${esc(r.name)}</code> ${kindChip(r.kind)}</div>
    <p class="fv-rule-plain">${r.plain ? esc(r.plain) : notRecorded()}</p>
    <p class="fv-rule-result"><b>${esc(resultText(r.result))}</b></p>
    <p class="fv-rule-went">${r.wentTo ? `went to <b>${esc(r.wentTo)}</b>` : `<span class="note">${placeText(r)}</span>`}</p>
  </article>`;

const planBlock = (plan) => {
  const rules = plan.model?.rules ?? [];
  if (!rules.length) return `<div class="fv-rules-plan">${planTitle(plan.folder)}<p>${notRecorded('rules not recorded (no check run)')}</p></div>`;
  return `<div class="fv-rules-plan">${planTitle(plan.folder)}<div class="fv-rules">${rules.map(ruleRow).join('')}</div></div>`;
};

const tableRows = (plans) => plans.flatMap((p) => (p.model?.rules ?? []).map((r) => [
  esc(`${plans.length > 1 ? `${p.folder}: ` : ''}${r.name}`), esc(r.plain ?? NOT_RECORDED), esc(kindText(r.kind)), esc(resultText(r.result)), esc(r.wentTo ?? placeText(r)),
]));

export const formalRuleBoardVisual = (formal) => {
  const plans = formal?.plans ?? [];
  if (!plans.length) return empty('No plan with a behavior model in this span.');
  return figure('fv-rules', 'Model rules: what each says, whether it holds, and where a break went',
    `${legend(Object.values(KINDS), 'Rule kinds')}${plans.map(planBlock).join('')}`,
    tableFallback('Model rules', ['Rule', 'Plain words', 'Kind', 'Result', 'Went to'], tableRows(plans)),
    'Breaks: the latest check run. Holds: the newest check run of each cfg that held it, over its distinct states.');
};
