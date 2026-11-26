// model/decisions.md: an assumption sweep's decision table in plain words, from a formal-decisions/v1 record. Pure.
// One row per combination of answers: the rules broken (with the shortest path), the reach targets that became
// unreachable, and what changed from the default answers. An answer that differs from the cfg default is bold.
import { flatSwitches } from './decisions.mjs';

export const cell = text => String(text).replace(/\|/g, '\\|');
export const plural = n => `${n} step${n === 1 ? '' : 's'}`;
export const listOr = (items, none = 'none') => (items.length ? items.join(', ') : none);

function answerText(record, combination) {
  return record.switches.map(s => {
    const value = combination.answers[s.id];
    const words = cell(value ? s.inference : s.alternative);
    return `${s.id}: ${value === s.default ? words : `**${words}**`}`;
  }).join('<br>');
}

export const withSteps = rules => rules.map(r => `${r.name} (${plural(r.steps)})`);

export function changeText({ newlyBroken, noLongerBroken, newlyUnreachable, pathChanged }) {
  const paths = pathChanged.map(p => `${p.name} ${p.from} → ${plural(p.to)}`);
  const parts = [['newly broken', newlyBroken], ['no longer broken', noLongerBroken], ['newly unreachable', newlyUnreachable],
    ['path', paths]].filter(([, names]) => names.length > 0).map(([label, names]) => `${label}: ${names.join(', ')}`);
  return listOr(parts.length ? [parts.join('; ')] : []);
}

function decisionRow(record, combination, k) {
  const base = [...withSteps(combination.baseRulesBroken), ...(combination.deadlock ? [`deadlock (${plural(combination.deadlock.steps)})`] : [])];
  return `| ${k + 1}${combination.isDefault ? ' (default)' : ''} | ${answerText(record, combination)} | `
    + `${listOr(withSteps(combination.featureRulesBroken))} | ${listOr(base)} | ${listOr(combination.reachUnreachable)} | `
    + `${changeText(combination.vsDefault)} |`;
}

function switchRow(s) {
  return `| ${s.id} | \`${s.name}\` | ${cell(s.question)} | ${cell(s.inference)} | ${cell(s.alternative)} | `
    + `${s.default ? 'TRUE' : 'FALSE'} | ${s.swept ? 'yes' : 'no'} |`;
}

function intro(record) {
  const swept = record.switches.filter(s => s.swept).map(s => s.id);
  const fixed = record.switches.filter(s => !s.swept).map(s => s.id);
  const stays = fixed.length ? ` (${fixed.join(', ')} ${fixed.length === 1 ? 'stays' : 'stay'} at ${fixed.length === 1 ? 'its' : 'their'} cfg value)` : '';
  return [
    `Swept ${listOr(swept)}${stays} in ${record.combinations.length} combinations of \`${record.cfg}\`, ${record.at}.`,
    'TLC checked every rule over the whole state space of each combination, one worker, breadth first: a path',
    'length is the shortest path to the break. A reach target (REACH_*) is meant to break; one that no longer breaks',
    'means those answers make the combination unreachable. Written by `assumption-sweep.mjs`; the record is',
    '`formal/decisions.json` (formal-decisions/v1).',
  ];
}

function flatNote(record) {
  const flat = flatSwitches(record);
  if (!flat.length) return [];
  return ['', `**No rule tells the answers apart:** ${flat.join(', ')}. Flipping it alone (the others at the inference) changes no rule result`,
    'or path length: the model has no rule this answer can break, so the sweep cannot inform the question.'];
}

export function decisionsMarkdown(record) {
  return [
    `# Assumption decisions: ${record.module}`, '', ...intro(record), '', '## Switches', '',
    '| Q | Constant | Question | TRUE (inference) | FALSE (alternative) | cfg | Swept |', '|---|---|---|---|---|---|---|',
    ...record.switches.map(switchRow), '', '## Decision table', '',
    '| # | Answers | Feature rules broken | Base rules broken | Reach targets unreachable | Change from the default |',
    '|---|---|---|---|---|---|',
    ...record.combinations.map((c, k) => decisionRow(record, c, k)), ...flatNote(record), '',
  ].join('\n');
}
