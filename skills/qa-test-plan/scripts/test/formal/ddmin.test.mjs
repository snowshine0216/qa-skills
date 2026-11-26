// ddmin: the pure delta-debugging planner (1-minimal) over the units of a replay window.
import { describe, expect, it } from 'vitest';
import { ddminNext } from '../../lib/formal/ddmin.mjs';

// Drives the planner to the end with a deterministic oracle; returns the asked candidates and the outcome.
function drive(size, reproduces, opts = {}) {
  const history = [];
  for (;;) {
    const next = ddminNext(size, history, opts);
    if (next.done) return { asked: history.map(h => h.units), ...next };
    history.push({ units: next.candidate, reproduced: reproduces(next.candidate) });
  }
}
const needs = (...units) => candidate => units.every(u => candidate.includes(u));

describe('ddminNext', () => {
  it('reduces 8 units to the two the failure needs and reports 1-minimality', () => {
    const r = drive(8, needs(2, 5));
    expect(r.final).toEqual([2, 5]);
    expect(r.oneMinimal).toBe(true);
    expect(r.budgetExhausted).toBe(false);
    expect(r.tested).toBe(r.asked.length);
  });

  it('asks only ordered, non-empty subsequences of the units, each once (cached)', () => {
    const r = drive(10, needs(0, 7, 9));
    const keys = r.asked.map(c => c.join(','));
    expect(new Set(keys).size).toBe(keys.length);
    r.asked.forEach(c => {
      expect(c.length).toBeGreaterThan(0);
      expect(c).toEqual([...c].sort((a, b) => a - b));
      c.forEach(u => expect(u >= 0 && u < 10).toBe(true));
    });
    expect(r.final).toEqual([0, 7, 9]);
  });

  it('keeps every unit when each one is needed (the window is already 1-minimal)', () => {
    const r = drive(3, needs(0, 1, 2));
    expect(r.final).toEqual([0, 1, 2]);
    expect(r.oneMinimal).toBe(true);
  });

  it('stops at the budget with the smallest reproducing candidate so far, not 1-minimal', () => {
    const r = drive(16, needs(3, 11), { budget: 8 });
    expect(r.tested).toBe(8);
    expect(r.budgetExhausted).toBe(true);
    expect(r.oneMinimal).toBe(false);
    expect(r.final.length).toBeLessThan(16);
    expect(needs(3, 11)(r.final)).toBe(true);
  });

  it('asks nothing for zero or one unit', () => {
    expect(ddminNext(1, [])).toEqual({ done: true, final: [0], oneMinimal: true, budgetExhausted: false, tested: 0 });
    expect(ddminNext(0, [])).toMatchObject({ done: true, final: [], oneMinimal: true });
  });

  it('is deterministic: the same history gives the same next candidate', () => {
    const history = [{ units: [0, 1, 2], reproduced: false }];
    expect(ddminNext(6, history)).toEqual(ddminNext(6, history));
    expect(ddminNext(6, history).candidate).toEqual([3, 4, 5]);
  });
});
