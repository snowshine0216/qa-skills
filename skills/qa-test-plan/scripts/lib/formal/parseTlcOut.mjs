// The counts of one TLC run, from its tlc.out. Pure. A missing or truncated file gives null counts and a reason,
// never a guess: the final count line is the only source.
const FINAL = /^([\d,]+) states generated, ([\d,]+) distinct states found, ([\d,]+) states left on queue\.$/;
const DEPTH = /^The depth of the complete state graph search is ([\d,]+)\.$/;

const count = text => Number(text.replace(/,/g, ''));
const lastMatch = (lines, pattern) => lines.reduce((found, line) => pattern.exec(line.trim()) ?? found, null);
const unknown = reason => ({ statesGenerated: null, distinctStates: null, depth: null, reason });

export function parseTlcOut(text) {
  if (text === null || text === undefined) return unknown('tlc.out is missing');
  const lines = text.split('\n');
  const final = lastMatch(lines, FINAL);
  if (!final) return unknown('tlc.out has no final state count');
  const depth = lastMatch(lines, DEPTH);
  return { statesGenerated: count(final[1]), distinctStates: count(final[2]), depth: depth ? count(depth[1]) : null, reason: null };
}
