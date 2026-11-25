// Assumption switches of a feature module (report-editor README, "Assumption switches"). Pure.
// A switch is a comment line
//   \* SWITCH Q<n>: <question>; TRUE = <inference>, FALSE = <alternative>
// followed by a line "CONSTANT <Name>" that declares the BOOLEAN constant the module branches on.
const MARK = /^\s*\\\*\s*SWITCH\b/;
// The TRUE text is greedy, so it runs to the last ", FALSE =": an inference may hold commas.
const SWITCH = /^\s*\\\*\s*SWITCH\s+(Q\d+)\s*:\s*(.+?)\s*;\s*TRUE\s*=\s*(.+)\s*,\s*FALSE\s*=\s*(.+?)\s*$/;
const DECLARE = /^\s*CONSTANTS?\s+([A-Za-z][A-Za-z0-9_]*)\s*$/;
const FORM = 'a SWITCH comment must read "\\* SWITCH Q<n>: <question>; TRUE = <inference>, FALSE = <alternative>"';

function switchAt(lines, i) {
  const match = SWITCH.exec(lines[i]);
  if (!match) return { problem: `line ${i + 1}: ${FORM}` };
  const [, id, question, inference, alternative] = match;
  const next = lines.slice(i + 1).find(line => line.trim() !== '') ?? '';
  const name = DECLARE.exec(next)?.[1];
  if (!name) return { problem: `line ${i + 1}: SWITCH ${id} must be followed by a "CONSTANT <Name>" line` };
  return { found: { id, name, question, inference: inference.trim(), alternative } };
}

const repeats = values => values.filter((value, k) => values.indexOf(value) !== k);
const unique = values => [...new Set(values)];

function duplicateProblems(switches) {
  return [
    ...unique(repeats(switches.map(s => s.id))).map(id => `SWITCH ${id} is declared twice`),
    ...unique(repeats(switches.map(s => s.name))).map(name => `CONSTANT ${name} is switched twice`),
  ];
}

export function parseSwitches(text) {
  const lines = String(text ?? '').split('\n');
  const read = lines.flatMap((line, i) => (MARK.test(line) ? [switchAt(lines, i)] : []));
  const switches = read.flatMap(r => (r.found ? [r.found] : []));
  const problems = [...read.flatMap(r => (r.problem ? [r.problem] : [])), ...duplicateProblems(switches)];
  return { switches: problems.length ? [] : switches, problems };
}
