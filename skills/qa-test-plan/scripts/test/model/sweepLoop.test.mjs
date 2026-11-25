import { describe, expect, it } from 'vitest';
import { advance, startCombination } from '../../lib/model/sweepLoop.mjs';

const CFG = 'SPECIFICATION Spec\nCONSTANT A = TRUE\nINVARIANT TypeOK\nINVARIANT INV_X\nINVARIANT REACH_Y\n';
const broken = (name, steps) => ({ kind: 'broken', name, steps, distinctStates: 10 });

describe('startCombination', () => {
  it('pins the answers and keeps every invariant of the cfg', () => {
    const state = startCombination(CFG, { A: false });
    expect(state).toMatchObject({ assignment: { A: false }, invariants: ['TypeOK', 'INV_X', 'REACH_Y'], breaks: [],
      deadlock: null, tlcRuns: 0, done: false, error: null });
    expect(state.cfg).toContain('CONSTANT A = FALSE');
    expect(state.cfg).not.toContain('CONSTANT A = TRUE');
  });
});

describe('advance', () => {
  it('records a break and drops that invariant from the next run', () => {
    const state = advance(startCombination(CFG, { A: true }), broken('REACH_Y', 2));
    expect(state).toMatchObject({ breaks: [{ name: 'REACH_Y', steps: 2 }], invariants: ['TypeOK', 'INV_X'], tlcRuns: 1, done: false });
    expect(state.cfg).not.toContain('REACH_Y');
    expect(state.cfg).toContain('INVARIANT INV_X');
  });

  it('records a deadlock and turns the deadlock check off', () => {
    const state = advance(startCombination(CFG, { A: true }), { kind: 'deadlock', name: null, steps: 5, distinctStates: 3 });
    expect(state).toMatchObject({ deadlock: 5, done: false });
    expect(state.cfg).toContain('CHECK_DEADLOCK FALSE');
  });

  it('finishes when a run holds, with its state count', () => {
    const first = advance(startCombination(CFG, { A: true }), broken('INV_X', 3));
    expect(advance(first, { kind: 'holds', name: null, steps: null, distinctStates: 42 }))
      .toMatchObject({ done: true, tlcRuns: 2, distinctStates: 42, breaks: [{ name: 'INV_X', steps: 3 }] });
  });

  it('stops with an error on a TLC error, a rule the cfg does not check or a second deadlock', () => {
    const start = startCombination(CFG, { A: true });
    expect(advance(start, { kind: 'error', reason: 'Error: boom' })).toMatchObject({ done: true, error: 'Error: boom' });
    expect(advance(start, broken('INV_GONE', 1))).toMatchObject({ done: true, error: 'TLC broke INV_GONE, which this run does not check' });
    const dead = advance(start, { kind: 'deadlock', steps: 2 });
    expect(advance(dead, { kind: 'deadlock', steps: 2 })).toMatchObject({ done: true, error: 'TLC found a deadlock with the deadlock check off' });
  });

  it('does not change the state it is given', () => {
    const start = startCombination(CFG, { A: true });
    const copy = structuredClone(start);
    advance(start, broken('INV_X', 3));
    expect(start).toEqual(copy);
  });
});
