// model/coverage.md: one row per base x feature arrow, mapped to plan cases or a disposition. Pure.
import { plainCell, tableCells } from '../../../../../lib/qa-plans/tableCells.mjs';
import { arrowKey } from './modelArrows.mjs';

const HEADER = ['from', 'step', 'to', 'covered by'];
const CASE = /^TC-\d+$/;
const DISPOSITION = /^Not tested:\s*(.*)$/i;
const show = ({ from, step, to }) => `"${from}" --[${step}]--> "${to}"`;
export const NO_TABLE = 'coverage.md has no | From | Step | To | Covered by | table';

const isHeader = line => line.trim().startsWith('|') && tableCells(line).map(c => c.toLowerCase()) .join('|') === HEADER.join('|');
const isSeparator = line => /^\s*\|?(\s*:?-{3,}:?\s*\|?)+\s*$/.test(line);

function readCover(cover, line) {
  if (!cover) return { cases: [], disposition: null, problem: `coverage.md line ${line}: no case or disposition` };
  const disposition = DISPOSITION.exec(cover);
  if (disposition) {
    const reason = disposition[1].trim();
    return { cases: [], disposition: reason || null, problem: reason ? null : `coverage.md line ${line}: "Not tested:" needs a reason` };
  }
  const cases = cover.split(',').map(item => item.trim());
  if (cases.every(item => CASE.test(item))) return { cases, disposition: null, problem: null };
  return { cases: [], disposition: null, problem: `coverage.md line ${line}: "${cover}" is neither TC-n nor "Not tested: <reason>"` };
}

function tableLines(lines) {
  const start = lines.findIndex(isHeader);
  if (start < 0) return null;
  const body = lines.slice(start + 1).map((text, k) => ({ text, line: start + k + 2 }));
  const end = body.findIndex(({ text }) => !text.trim().startsWith('|'));
  return (end < 0 ? body : body.slice(0, end)).filter(({ text }) => !isSeparator(text));
}

export function parseCoverage(markdown) {
  const lines = tableLines(markdown.split('\n'));
  if (!lines) return { rows: [], problems: [NO_TABLE] };
  const read = lines.map(({ text, line }) => {
    // From, Step and To stay exactly as --list wrote them; only "Covered by" may carry markdown.
    const [from = '', step = '', to = '', cover = ''] = tableCells(text);
    const { problem, ...covered } = readCover(plainCell(cover), line);
    return { row: { line, from, step, to, ...covered }, problem };
  });
  const firstLine = new Map();
  const repeats = read.flatMap(({ row }) => {
    const key = arrowKey(row);
    if (!firstLine.has(key)) { firstLine.set(key, row.line); return []; }
    return [`coverage.md line ${row.line} repeats the arrow on line ${firstLine.get(key)}`];
  });
  return { rows: read.map(({ row }) => row), problems: [...read.flatMap(({ problem }) => (problem ? [problem] : [])), ...repeats] };
}

// Problems between the model's arrows and the table; caseIds (the plan's cases) is optional.
export function coverageProblems({ arrows, rows, caseIds }) {
  const listed = new Set(rows.map(arrowKey));
  const modeled = new Set(arrows.map(arrowKey));
  const known = caseIds ? new Set(caseIds) : null;
  return [
    ...arrows.filter(arrow => !listed.has(arrowKey(arrow))).map(arrow => `arrow not covered: ${show(arrow)}`),
    ...rows.filter(row => !modeled.has(arrowKey(row)))
      .map(row => `coverage.md line ${row.line} lists an arrow the model does not have: ${show(row)}`),
    ...(known ? rows.flatMap(row => row.cases.filter(id => !known.has(id))
      .map(id => `coverage.md line ${row.line} names ${id}, which is not a plan case`)) : []),
  ];
}

const cell = text => text.replace(/\|/g, '\\|');

// A coverage table skeleton with an empty "Covered by" column, for the plan author to fill in.
export function arrowTable(arrows) {
  const rows = arrows.map(a => `| ${cell(a.from)} | ${cell(a.step)} | ${cell(a.to)} |  |`);
  return ['| From | Step | To | Covered by |', '|---|---|---|---|', ...rows, ''].join('\n');
}
