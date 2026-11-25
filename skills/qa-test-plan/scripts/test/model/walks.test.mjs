import { describe, expect, it } from 'vitest';
import { buildWalks } from '../../lib/model/walks.mjs';

// S1 and S2 are start states. Arrows are keyed by name; YouUndo is a hidden step (no reader label).
//   S1 -open-> A -x-> C -undo-> A -far1-> E1 -far2-> E2 -far3-> E3      S2 -open-> B -x-> D      Z -x-> Y
const node = (name, start = false) => [name, { vars: { name }, start }];
const nodes = new Map([
  node('S1', true), node('S2', true), node('A'), node('B'), node('C'), node('D'),
  node('E1'), node('E2'), node('E3'), node('Z'), node('Y'),
]);
const edge = (from, action, to, key = null) => ({ from, to, action, key });
const EDGES = [
  edge('S1', 'YouOpen', 'A', 'open'), edge('S2', 'YouOpen', 'B'),
  edge('A', 'YouClickX', 'C', 'x@A'), edge('C', 'YouUndo', 'A'), edge('B', 'YouClickX', 'D', 'x@B'),
  edge('A', 'YouGo1', 'E1'), edge('E1', 'YouGo2', 'E2'), edge('E2', 'YouGo3', 'E3', 'far'),
  edge('Z', 'YouClickX', 'Y', 'z'),
];
const STEPS = { YouOpen: 'you open it', YouClickX: 'you click x', YouGo1: 'you go 1', YouGo2: 'you go 2', YouGo3: 'you go 3' };

const walks = (targets, { maxSteps = 12, edges = EDGES } = {}) => buildWalks({
  nodes,
  edges,
  labelOf: vars => `at ${vars.name}`,
  stepOf: action => STEPS[action] ?? null,
  arrowKeyOf: e => e.key,
  targetKeys: new Set(targets),
  maxSteps,
});
const route = walk => [walk.start, ...walk.steps.map(s => s.to)].join(' ');

describe('buildWalks', () => {
  it('walks from a start state to a target arrow, with reader labels', () => {
    const out = walks(['x@A']);
    expect(out.uncovered).toEqual([]);
    expect(out.walks).toEqual([{
      start: 'S1', startState: 'at S1', overLong: false,
      steps: [
        { from: 'S1', to: 'A', action: 'YouOpen', step: 'you open it', state: 'at A', key: 'open', target: false, newArrow: true },
        { from: 'A', to: 'C', action: 'YouClickX', step: 'you click x', state: 'at C', key: 'x@A', target: true, newArrow: true },
      ],
    }]);
  });

  it('starts at the start state that reaches a target soonest', () => {
    expect(walks(['x@B']).walks.map(route)).toEqual(['S2 B D']);
  });

  it('counts every arrow on a path as covered, so one walk can cover several targets', () => {
    const out = walks(['open', 'x@A']);
    expect(out.walks.map(route)).toEqual(['S1 A C']);
    expect(out.walks[0].steps.map(s => s.target)).toEqual([true, true]);
  });

  it('keeps walking from where it is and names a hidden step by its action in brackets', () => {
    const out = walks(['x@A', 'far']);
    expect(out.walks.map(route)).toEqual(['S1 A C A E1 E2 E3']);
    expect(out.walks[0].steps[2]).toMatchObject({ action: 'YouUndo', step: '[YouUndo]', key: null, newArrow: false });
  });

  it('ends a walk before a leg that would pass maxSteps, and flags a first leg longer than it', () => {
    const out = walks(['x@A', 'far'], { maxSteps: 3 });
    expect(out.walks.map(route)).toEqual(['S1 A C', 'S1 A E1 E2 E3']);
    expect(out.walks.map(w => w.overLong)).toEqual([false, true]);
    expect(out.walks[1].steps[0]).toMatchObject({ key: 'open', newArrow: false });
  });

  it('lists targets no start state reaches, and targets the graph does not have, as uncovered', () => {
    const out = walks(['ghost', 'x@A', 'z']);
    expect(out.walks.map(route)).toEqual(['S1 A C']);
    expect(out.uncovered).toEqual(['ghost', 'z']);
  });

  it('breaks ties by edge order', () => {
    const tie = [edge('S1', 'YouGo1', 'B', 'p'), edge('S1', 'YouGo2', 'C', 'q'), edge('B', 'YouGo1', 'S1'), edge('C', 'YouGo2', 'S1')];
    expect(walks(['p', 'q'], { edges: tie }).walks.map(route)).toEqual(['S1 B S1 C']);
    expect(walks(['p', 'q'], { edges: [tie[1], tie[0], tie[3], tie[2]] }).walks.map(route)).toEqual(['S1 C S1 B']);
  });

  it('returns no walks when there is no target', () => {
    expect(walks([])).toEqual({ walks: [], uncovered: [] });
  });

  it('fails on a step that names a state the graph does not have', () => {
    expect(() => walks(['x@A'], { edges: [...EDGES, edge('A', 'YouGo1', 'NOPE')] })).toThrow(/NOPE/);
  });
});
