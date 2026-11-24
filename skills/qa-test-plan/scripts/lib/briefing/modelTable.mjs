// Pure: when the plan has a behavior model, the briefing embeds its base x feature arrow table unchanged
// (model/coverage.md) and the plan's Coverage links that file. check-model-coverage.mjs checks coverage.md
// against the model; this checks the briefing and the plan against coverage.md.
import { NO_TABLE, parseCoverage } from '../model/coverageTable.mjs';
import { arrowKey } from '../model/modelArrows.mjs';
import { sectionLines } from './markdownSection.mjs';

export const MODEL_TABLE_HEADING = '## State combinations (behavior model)';
const TABLE = '| From | Step | To | Covered by |';
const COVERAGE_LINK = /\]\(model\/coverage\.md(?:#[^)]*)?\)/;

const show = ({ from, step, to }) => `"${from}" --[${step}]--> "${to}"`;
const coverOf = ({ cases, disposition }) => {
  if (cases.length) return cases.join(', ');
  return disposition === null ? '' : `Not tested: ${disposition}`;
};

// Rows keyed by arrow (the first of any repeats) plus the repeated arrows; null when the text has no arrow table.
function arrowRows(text) {
  const { rows, problems } = parseCoverage(text);
  if (problems.includes(NO_TABLE)) return null;
  const keys = rows.map(arrowKey);
  const repeated = rows.filter((_, k) => keys.indexOf(keys[k]) !== k);
  return { byKey: new Map(rows.map((row, k) => [keys[k], row]).reverse()), repeated };
}

function rowProblems({ byKey: expected }, { byKey: actual, repeated }) {
  const missing = [...expected].filter(([key]) => !actual.has(key))
    .map(([, row]) => `briefing.md arrow table misses ${show(row)} from model/coverage.md`);
  const extra = [...actual].filter(([key]) => !expected.has(key))
    .map(([, row]) => `briefing.md arrow table lists ${show(row)}, which model/coverage.md does not have`);
  const differs = [...actual].filter(([key, row]) => expected.has(key) && coverOf(expected.get(key)) !== coverOf(row))
    .map(([key, row]) => `briefing.md arrow table says "${coverOf(row)}" for ${show(row)}; model/coverage.md says "${coverOf(expected.get(key))}"`);
  const repeats = [...new Map(repeated.map(row => [arrowKey(row), row])).values()]
    .map(row => `briefing.md arrow table lists ${show(row)} more than once`);
  return [...missing, ...extra, ...differs, ...repeats];
}

const linksCoverage = planText => COVERAGE_LINK.test((sectionLines(planText, '## Coverage') ?? []).join('\n'));

function planLinkProblems(planText) {
  return linksCoverage(planText) ? [] : ['test-plan.md Coverage has no row linking model/coverage.md'];
}

// No model: neither the briefing section nor the plan's Coverage row may point at one.
function noModelProblems(planText, briefingSection) {
  return [
    ...(briefingSection ? [`briefing.md has "${MODEL_TABLE_HEADING}" but model/coverage.md is missing`] : []),
    ...(linksCoverage(planText) ? ['test-plan.md Coverage links model/coverage.md, which is missing: delete the row or add the model'] : []),
  ];
}

function tableProblems(briefingSection, coverageText) {
  const expected = arrowRows(coverageText);
  if (!expected) return [`model/coverage.md has no ${TABLE} table`];
  const actual = arrowRows(briefingSection.join('\n'));
  if (!actual) return [`briefing.md "${MODEL_TABLE_HEADING}" has no ${TABLE} table`];
  return rowProblems(expected, actual);
}

export function modelTableProblems({ planText, briefingText, coverageText }) {
  const briefingSection = sectionLines(briefingText, MODEL_TABLE_HEADING);
  if (coverageText === null) return noModelProblems(planText, briefingSection);
  if (!briefingSection) return [`model/coverage.md exists but briefing.md has no "${MODEL_TABLE_HEADING}" section`];
  return [...tableProblems(briefingSection, coverageText), ...planLinkProblems(planText)];
}
