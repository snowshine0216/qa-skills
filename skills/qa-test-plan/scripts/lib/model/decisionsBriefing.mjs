// Per question, the rows of an assumption sweep to paste under that question in briefing.md
// (assumption-sweep.mjs --briefing). Pure. For each switch: the default combination (every answer at the
// inference) and the one combination that flips only this switch, so the rows read "what this answer alone does".
import { changes, flipOf } from './decisions.mjs';
import { cell, changeText, listOr, plural, withSteps } from './decisionsMarkdown.mjs';

const HEADER = ['| Answer (other questions at the inference) | Rules broken (shortest path) | Reach targets unreachable | Change from the inference |',
  '|---|---|---|---|'];
const FLAT = 'No rule result tells the two answers apart: the model has no rule this answer can break.';

const brokenText = c => listOr([...withSteps([...c.featureRulesBroken, ...c.baseRulesBroken]),
  ...(c.deadlock ? [`deadlock (${plural(c.deadlock.steps)})`] : [])]);

function answerLabel(s, value) {
  const words = cell(value ? s.inference : s.alternative);
  return `${value ? 'TRUE' : 'FALSE'}${value === s.default ? ' (inference)' : ''}: ${words}`;
}

const row = (s, c) => `| ${answerLabel(s, c.answers[s.id])} | ${brokenText(c)} | ${listOr(c.reachUnreachable)} | ${changeText(c.vsDefault)} |`;

function section(record, s) {
  const head = `### ${s.id}: ${cell(s.question)}`;
  const flip = s.swept ? flipOf(record, s.id) : null;
  if (!flip) return [head, '', `Not swept (--only); its cfg value is ${s.default ? 'TRUE' : 'FALSE'}: ${cell(s.default ? s.inference : s.alternative)}.`];
  const base = record.combinations.find(c => c.isDefault);
  return [head, '', ...HEADER, row(s, base), row(s, flip), ...(changes(flip) ? [] : ['', FLAT])];
}

export function decisionsBriefing(record) {
  const sections = record.switches.flatMap(s => [...section(record, s), '']);
  return [`<!-- assumption-sweep ${record.module}, ${record.at}; full table: model/decisions.md -->`, '', ...sections].join('\n');
}
