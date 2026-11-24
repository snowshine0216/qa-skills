// The Results table of model/coverage.md, `| Result | Kind | Went to |`: where each TLC result went in the plan.
// Pure. It is checked against the feature folder's runs.jsonl: every result of the latest check run needs a row of
// the right kind, and some able-to-fail run must have broken a feature rule (a broken rule that is not a base rule,
// baseRules.mjs). base-gap rows have no TLC counterpart; the agent writes them.
import { plainCell, tableCells } from '../../../../../lib/qa-plans/tableCells.mjs';

const HEADER = 'result|kind|went to';
export const KINDS = Object.freeze(['rule-break', 'reach', 'deadlock', 'base-rule', 'base-gap']);
const TARGET = /^(Q\d+|Align \d+|TC-\d+|BG-\d+)$/;
const NONE = /^none:\s*(.*)$/i;
export const NO_RESULTS_TABLE = 'coverage.md has no | Result | Kind | Went to | table';

const isHeader = line => line.trim().startsWith('|') && tableCells(line).map(c => c.toLowerCase()).join('|') === HEADER;
const isSeparator = line => /^\s*\|?(\s*:?-{3,}:?\s*\|?)+\s*$/.test(line);
const at = line => `coverage.md Results line ${line}`;

function tableLines(lines) {
  const start = lines.findIndex(isHeader);
  if (start < 0) return null;
  const body = lines.slice(start + 1).map((text, k) => ({ text, line: start + k + 2 }));
  const end = body.findIndex(({ text }) => !text.trim().startsWith('|'));
  return (end < 0 ? body : body.slice(0, end)).filter(({ text }) => !isSeparator(text));
}

function readWentTo(cell, line) {
  const none = NONE.exec(cell);
  if (none) return none[1].trim() ? { wentTo: [], none: none[1].trim() } : { wentTo: [], none: null, problem: `${at(line)}: "none:" needs a reason` };
  const targets = cell.split(',').map(item => item.trim());
  if (cell && targets.every(item => TARGET.test(item))) return { wentTo: targets, none: null };
  return { wentTo: [], none: null, problem: `${at(line)}: "${cell}" is not Qn, Align n, TC-n, BG-n or "none: <reason>"` };
}

function readRow({ text, line }) {
  const [result = '', kindCell = '', went = ''] = tableCells(text).map(plainCell);
  const kind = kindCell.toLowerCase();
  const { problem, ...target } = readWentTo(went, line);
  const kindProblem = KINDS.includes(kind) ? [] : [`${at(line)}: kind "${kindCell}" is not ${KINDS.slice(0, -1).join(', ')} or base-gap`];
  return { row: { line, result, kind, ...target }, problems: [...kindProblem, ...(problem ? [problem] : [])] };
}

export function parseResults(markdown) {
  const lines = tableLines(markdown.split('\n'));
  if (!lines) return { rows: [], problems: [NO_RESULTS_TABLE] };
  const read = lines.map(readRow);
  const first = new Map();
  const repeats = read.flatMap(({ row }) => {
    if (!first.has(row.result)) { first.set(row.result, row.line); return []; }
    return [`${at(row.line)} repeats ${row.result} from line ${first.get(row.result)}`];
  });
  return { rows: read.map(({ row }) => row), problems: [...read.flatMap(r => r.problems), ...repeats] };
}

const kindOf = (name, baseRules) => (baseRules.has(name) ? 'base-rule' : 'rule-break');

function checkProblems(rows, check, baseRules) {
  if (check.rulesBroken === null) return ['the latest check run has no rule results (its report.md was missing): rerun it'];
  const expected = [...check.rulesBroken.map(r => ({ name: r.name, kind: kindOf(r.name, baseRules) })),
    ...check.reach.map(r => ({ name: r.name, kind: 'reach' }))];
  const missing = expected.flatMap(({ name, kind }) => {
    const row = rows.find(r => r.result === name);
    if (!row) return [`coverage.md Results has no row for ${name}, which broke in the latest check run (${check.endedAt})`];
    return row.kind === kind ? [] : [`${at(row.line)} says ${name} is ${row.kind}; it is a ${kind} (latest check run)`];
  });
  const deadlock = check.deadlock && !rows.some(r => r.kind === 'deadlock')
    ? [`coverage.md Results has no deadlock row, and the latest check run deadlocked (${check.endedAt})`] : [];
  return [...missing, ...deadlock];
}

const brokeFeatureRule = (run, baseRules) => (run.rulesBroken ?? []).some(r => !baseRules.has(r.name));

// runs: parsed runs.jsonl pointers in file order; baseRules: Set of base rule names; caseIds: optional plan cases.
export function resultsProblems({ rows, runs, baseRules, caseIds }) {
  const check = runs.filter(run => run.purpose === 'check').at(-1);
  const known = caseIds ? new Set(caseIds) : null;
  return [
    ...(check ? checkProblems(rows, check, baseRules) : ['formal/runs.jsonl has no check run: run run-feature.sh on model/ (behavior-model.md step 4)']),
    ...(runs.some(run => run.purpose === 'able-to-fail' && brokeFeatureRule(run, baseRules)) ? []
      : ['no able-to-fail run broke a feature rule: break a copy of the module and run run-feature.sh --purpose able-to-fail --feature-dir <feature-dir> on it (behavior-model.md step 5)']),
    ...(known ? rows.flatMap(row => row.wentTo.filter(id => id.startsWith('TC-') && !known.has(id))
      .map(id => `${at(row.line)} names ${id}, which is not a plan case`)) : []),
  ];
}
