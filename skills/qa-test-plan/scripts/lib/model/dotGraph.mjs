// Reads TLC's state graph dump (-dump dot,actionlabels) one line at a time. Pure.
import { parseTlaValue } from './tlaValue.mjs';

const EDGE = /^(-?\d+) -> (-?\d+) \[label="([^"]*)"/;
const NODE = /^(-?\d+) \[label="((?:[^"\\]|\\.)*)"(,style = filled)?/;

const unescapeDot = text => text.replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c));

// One dump line: { node: { id, label, start } }, { edge: { from, to, action } }, or null for the frame.
export function readDotLine(line) {
  const edge = EDGE.exec(line);
  if (edge) return { edge: { from: edge[1], to: edge[2], action: edge[3] } };
  const node = NODE.exec(line);
  if (node) return { node: { id: node[1], label: unescapeDot(node[2]), start: Boolean(node[3]) } };
  return null;
}

function parsePart(part) {
  const match = /^(\w+)\s*=\s*([\s\S]*)$/.exec(part);
  if (!match) throw new Error(`cannot read the TLC state line "${part}"`);
  return [match[1], parseTlaValue(match[2])];
}

// A state label ("/\ x = 1\n/\ y = 2") as view variables. The cache shares parts that repeat across
// states, which keeps a large graph in memory; the caller owns it.
export function parseStateLabel(label, cache = new Map()) {
  const body = label.startsWith('/\\ ') ? label.slice(3) : label;
  const pairs = body.split('\n/\\ ').map(part => {
    if (!cache.has(part)) cache.set(part, parsePart(part));
    return cache.get(part);
  });
  return Object.fromEntries(pairs);
}
