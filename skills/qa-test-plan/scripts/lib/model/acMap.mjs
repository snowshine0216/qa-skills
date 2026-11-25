// model/ac-map.md: one row per acceptance criterion, mapped to a feature rule (INV_*), a reach target (REACH_*),
// a feature action, or "not modelled: <reason>"; a plan case id (TC-n) is only a secondary reference. Pure.
import { plainCell, tableCells } from '../../../../../lib/qa-plans/tableCells.mjs';
import { cfgInvariants as cfgInvariantList } from '../formal/baseRules.mjs';

export const NO_AC_TABLE = 'ac-map.md has no | AC | Text (short) | Maps to | Note | table';
const AC_ID = /^AC\d+[a-z]?$/;
// A range is "AC1-3" / "AC5..AC6" (no spaces), or "AC4 – AC6" (spaced, with AC on both ends): "AC4 - 10 rows" is prose.
const TO = '(?:(?:\\.\\.|[-–])(?:AC)?(\\d+)|\\s*(?:\\.\\.|[-–])\\s*AC(\\d+))';
const AC_MENTION = new RegExp(`\\bAC(\\d+)([a-z]?)(?:${TO})?(?![A-Za-z0-9_])`, 'g');
const RANGE = new RegExp(`AC(\\d+)${TO}`, 'g');
const NOT_MODELLED = /^not modell?ed:\s*(.*)$/i;
const OPERATOR = /^[A-Za-z_][A-Za-z0-9_]*$/;
const CASE = /^TC-\d+$/;
const RULE = /^(INV|REACH)_/;

const numbers = (from, to) => Array.from({ length: Math.max(to - from + 1, 0) }, (_, k) => from + k);
const unique = items => [...new Set(items)];

// AC ids in free text, in order of first sight; "AC1–3", "AC8-9" and "AC5..AC6" expand to every number.
export function acIdsIn(text) {
  const found = [...text.matchAll(AC_MENTION)].flatMap(([, from, letter, bare, spaced]) => {
    const to = bare || spaced;
    return to && !letter ? numbers(Number(from), Number(to)).map(n => `AC${n}`) : [`AC${from}${letter}`];
  });
  return unique(found);
}

// Operators defined at the start of a line (`Name ==` or `Name(args) ==`), as a Set.
export const definedOperators = tla =>
  new Set([...tla.matchAll(/^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^)]*\))?\s*==/gm)].map(([, name]) => name));

// Names after INVARIANT / INVARIANTS in a TLC cfg (multi-line blocks, comments skipped: the shared parser), as a Set.
export const cfgInvariants = cfg => new Set(cfgInvariantList(cfg));

const isSeparator = line => /^\s*\|?(\s*:?-{3,}:?\s*\|?)+\s*$/.test(line);
const headerOf = line => tableCells(line).map(cell => plainCell(cell).toLowerCase());
const isHeader = line => line.trim().startsWith('|') && headerOf(line)[0] === 'ac' && headerOf(line).includes('maps to');

function readRanges(lines) {
  return lines.flatMap((text, k) => {
    const source = /^\s*\**Source:?\**(.*)$/i.exec(text);
    return source ? [...source[1].matchAll(RANGE)].map(([, from, bare, spaced]) => ({ from: Number(from), to: Number(bare || spaced), line: k + 1 })) : [];
  });
}

function readMapping(cell, where) {
  const reason = NOT_MODELLED.exec(cell);
  if (reason) {
    const text = reason[1].trim();
    return { names: [], notModelled: text || null, problems: text ? [] : [`${where}: "not modelled:" needs a reason`] };
  }
  const items = cell.split(/[,;]/).map(item => plainCell(item)).filter(Boolean);
  if (items.length === 0) {
    return { names: [], notModelled: null, problems: [`${where}: Maps to is empty; name a rule, reach target or action, or write "not modelled: <reason>"`] };
  }
  const bad = items.filter(item => !OPERATOR.test(item) && !CASE.test(item));
  return { names: items.filter(item => !bad.includes(item)), notModelled: null,
    problems: bad.map(item => `${where}: "${item}" is not a TLA+ operator name or a TC id`) };
}

function readRow(cells, column, line) {
  const id = plainCell(cells[column.ac] ?? '');
  if (!AC_ID.test(id)) return { row: null, problems: [`ac-map.md line ${line}: "${id}" is not an AC id (AC<n> or AC<n><letter>)`] };
  const { problems, ...mapping } = readMapping(plainCell(cells[column.maps] ?? ''), `ac-map.md line ${line} (${id})`);
  return { row: { line, id, text: plainCell(cells[column.text] ?? ''), ...mapping }, problems };
}

function tableRows(lines) {
  const start = lines.findIndex(isHeader);
  if (start < 0) return null;
  const header = headerOf(lines[start]);
  const column = { ac: 0, maps: header.indexOf('maps to'), text: header.findIndex(cell => cell.startsWith('text')) };
  const body = lines.slice(start + 1).map((text, k) => ({ text, line: start + k + 2 }));
  const end = body.findIndex(({ text }) => !text.trim().startsWith('|'));
  return (end < 0 ? body : body.slice(0, end)).filter(({ text }) => !isSeparator(text))
    .map(({ text, line }) => readRow(tableCells(text), column, line));
}

export function parseAcMap(markdown) {
  const lines = markdown.split('\n');
  const read = tableRows(lines);
  if (!read) return { ranges: [], rows: [], problems: [NO_AC_TABLE] };
  return { ranges: readRanges(lines), rows: read.flatMap(({ row }) => (row ? [row] : [])), problems: read.flatMap(r => r.problems) };
}

function missingMentions(listed, mentioned) {
  const ids = unique(mentioned.flatMap(({ ids: found }) => found)).filter(id => !listed.has(id));
  return ids.map(id => {
    const files = mentioned.filter(({ ids: found }) => found.includes(id)).map(({ file }) => file);
    return `${id} appears in ${files.join(', ')} but has no row in model/ac-map.md`;
  });
}

const rangeGaps = (listed, ranges) => ranges.flatMap(({ from, to, line }) => numbers(from, to)
  .filter(n => !listed.has(`AC${n}`)).map(n => `AC${n} is in the declared range AC${from}..AC${to} (line ${line}) but has no row`));

function nameProblem(name, { defined, invariants, known }) {
  if (CASE.test(name)) return known && !known.has(name) ? `${name} is not a plan case` : null;
  if (!defined.has(name)) return `${name} is not defined in the module or its base`;
  if (RULE.test(name) && !invariants.has(name)) return `${name} is defined but not checked: add INVARIANT ${name} to the feature cfg`;
  return null;
}

function rowProblems(row, context) {
  const where = `ac-map.md line ${row.line} (${row.id})`;
  const names = row.names.map(name => nameProblem(name, context)).filter(Boolean).map(problem => `${where}: ${problem}`);
  const onlyCases = row.names.length > 0 && row.names.every(name => CASE.test(name));
  return onlyCases ? [...names, `${where}: maps only to plan cases; a TC id is a secondary reference, add a rule, reach target or action, or "not modelled: <reason>"`] : names;
}

function repeats(rows) {
  const first = new Map();
  return rows.flatMap(row => {
    if (!first.has(row.id)) { first.set(row.id, row.line); return []; }
    return [`ac-map.md line ${row.line} repeats ${row.id} from line ${first.get(row.id)}`];
  });
}

// map: parseAcMap output; mentioned: [{ file, ids }]; defined / invariants: Sets of names; caseIds optional.
export function acMapProblems({ map, mentioned, defined, invariants, caseIds }) {
  const listed = new Set(map.rows.map(({ id }) => id));
  const context = { defined, invariants, known: caseIds ? new Set(caseIds) : null };
  return [
    ...map.problems,
    ...missingMentions(listed, mentioned),
    ...rangeGaps(listed, map.ranges),
    ...map.rows.flatMap(row => rowProblems(row, context)),
    ...repeats(map.rows),
  ];
}
