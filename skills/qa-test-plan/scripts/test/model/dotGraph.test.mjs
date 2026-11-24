import { describe, expect, it } from 'vitest';
import { parseStateLabel, readDotLine } from '../../lib/model/dotGraph.mjs';

// Lines exactly as TLC 2.19 writes them with -dump dot,actionlabels.
const START = String.raw`-176 [label="/\\ r = [a |-> \"q\\\"t\", b |-> <<1, 2>>]\n/\\ s = {}\n/\\ x = 0",style = filled]`;
const NODE = String.raw`8887 [label="/\\ x = 2"];`;
const EDGE = '-176 -> -761 [label="YouOpenReport",color="black",fontcolor="black"];';
const START_LABEL = [String.raw`/\ r = [a |-> "q\"t", b |-> <<1, 2>>]`, String.raw`/\ s = {}`, String.raw`/\ x = 0`].join('\n');
const line = (...parts) => parts.map(p => String.raw`/\ ` + p).join('\n');

describe('readDotLine', () => {
  it('reads a start state, unescaping the label', () => {
    expect(readDotLine(START)).toEqual({ node: { id: '-176', start: true, label: START_LABEL } });
  });

  it('reads a plain state and a step', () => {
    expect(readDotLine(NODE)).toEqual({ node: { id: '8887', start: false, label: line('x = 2') } });
    expect(readDotLine(EDGE)).toEqual({ edge: { from: '-176', to: '-761', action: 'YouOpenReport' } });
  });

  it('ignores the graph frame', () => {
    expect(readDotLine('strict digraph DiskGraph {')).toBeNull();
    expect(readDotLine('color="white";')).toBeNull();
    expect(readDotLine('}')).toBeNull();
  });
});

describe('parseStateLabel', () => {
  it('turns a state label into view variables', () => {
    expect(parseStateLabel(START_LABEL)).toEqual({ r: { a: 'q"t', b: { 1: 1, 2: 2 } }, s: [], x: 0 });
  });

  it('shares parsed parts through the cache it is given', () => {
    const cache = new Map();
    const a = parseStateLabel(line('r = [a |-> 1]', 'x = 0'), cache);
    const b = parseStateLabel(line('r = [a |-> 1]', 'x = 1'), cache);
    expect(a.r).toBe(b.r);
    expect(b.x).toBe(1);
  });

  it('names a line it cannot read', () => {
    expect(() => parseStateLabel(line('x = 0', 'garbage'))).toThrow(/garbage/);
  });
});
